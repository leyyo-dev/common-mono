import { DeveloperError } from '../errors/base.error.ts';
import { CommonConfig } from '../config/common.config.ts';
import { config } from '../config/engine.ts';
import { logger } from '../log/logger.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import type { HookTransport } from './hook-transport.ts';
import type { HubArea } from './hub-area.ts';
import { hubSigning, type HubRefusal } from './hub-signing.ts';

const log = logger.named('leyyo.core.Hub');

/** How often a dropped message of one channel and one reason is warned about at most. */
const DROP_WARN_MS = 60_000;

/**
 * What the hub checks about signatures: the keys of the areas at start, and the signature of every
 * downstream message before its area sees it. One per hub, since it counts the dropped messages.
 * @internal
 */
export class HubSignatureGate {
  /** Channel NUL reason → when it was warned about last and how many were dropped since. */
  private _drops = new Map<string, { at: number; count: number }>();

  /**
   * Checks the keys at start (a short one or a PEM that is not an Ed25519 key stops it). Downstream
   * messages taken without a signature stop the start in production (`hubSigning.isKeyRequired`:
   * `deployment.environment`, production until it is stated, outside local runs;
   * `leyyo.core.hub.signature.required`) and are warned about once in the other environments,
   * outside local runs.
   * @throws {DeveloperError} `leyyo.core.hub.signature.required` in production without a key.
   */
  async check(
    areas: Iterable<HubArea>,
    transportOf: (area: string) => HookTransport | undefined,
  ): Promise<void> {
    let isUnsigned = false;
    let isShared = false;
    for (const area of areas) {
      const listens = (area.channels?.length ?? 0) > 0 || area.resync !== undefined;
      if (!listens || transportOf(area.name) === undefined) {
        continue;
      }
      const keys = hubSigning.keysOf(area.signingKeys?.());
      const current = keys.current;
      // Reading the keys checks their bytes too, before the first message needs them.
      for (const key of [keys.current, keys.previous]) {
        if (key !== undefined) {
          await hubSigning.keyIdOf(key);
        }
      }
      if (current === undefined) {
        isUnsigned = true;
      } else if (!hubSigning.isKeyPair(current)) {
        isShared = true;
      }
    }
    const common = config.isLoaded ? config.get(CommonConfig) : undefined;
    const isLocal = common?.isLocal === true;
    if (isUnsigned && hubSigning.isKeyRequired) {
      // Production never takes unsigned commands: anyone on the transport could send them. The
      // environment is `deployment.environment`, production until it is stated.
      throw new DeveloperError(
        'leyyo.core.hub.signature.required',
        'the hub would take downstream messages without a signature in production',
        {
          hint: 'Anyone who can publish to the hub transport could change levels, watched errors or config values; in production (also while neither DEPLOY_ENV nor NODE_ENV states the environment) the hub starts only with a key to check them.',
          fix: 'Set HUB_VERIFY_KEY to the public Ed25519 key of the central application, which signs with its private key (HUB_SIGNING_KEY); on a developer machine set DEPLOY_ENV=development or IS_LOCAL=true.',
        },
      );
    }
    if (isUnsigned && common !== undefined && !isLocal) {
      developerWarnings.warn(
        'leyyo.core.hub.signature.none',
        'the hub takes downstream messages without a signature',
        {
          hint: 'Anyone who can publish to the hub transport can change levels, watched errors or config values.',
          fix: 'Set HUB_VERIFY_KEY to the public Ed25519 key of the central application, which signs with its private key (HUB_SIGNING_KEY).',
        },
      );
    }
    if (isShared && common !== undefined && !isLocal) {
      developerWarnings.warn(
        'leyyo.core.hub.signature.shared',
        'the hub checks downstream messages with a shared key',
        {
          hint: 'Every service that holds an HMAC key can sign commands with it: one leaked pod can silence the logs or change config values of all.',
          fix: 'Give the central application an Ed25519 private key (HUB_SIGNING_KEY, PEM) and the services only its public key (HUB_VERIFY_KEY).',
        },
      );
    }
  }

  /**
   * The data of a downstream message without its signature, when its signature holds (or no key
   * is set outside production: `hubSigning.openCommand`); a refused message is warned about, at
   * most once a minute per channel and reason. `reader` is the mode the channel is heard in: an
   * area that hears one channel in both gets a message twice, and neither is a replay.
   */
  async open(
    area: HubArea,
    channel: string,
    data: unknown,
    reader?: string,
  ): Promise<{ ok: true; data: unknown } | { ok: false }> {
    const opened = await hubSigning.openCommand(
      channel,
      data,
      hubSigning.keysOf(area.signingKeys?.()),
      undefined,
      reader,
    );
    if (opened.ok) {
      return opened;
    }
    this._warnDrop(channel, opened.reason);
    return { ok: false };
  }

  /** Forgets the counts of the dropped messages. */
  reset(): void {
    this._drops = new Map();
  }

  private _warnDrop(channel: string, reason: HubRefusal): void {
    const key = `${channel}\u0000${reason}`;
    const now = Date.now();
    const drop = this._drops.get(key);
    if (drop !== undefined && now - drop.at < DROP_WARN_MS) {
      drop.count += 1;
      return;
    }
    this._drops.set(key, { at: now, count: 0 });
    log.warn('a hub message without a valid signature is dropped', {
      channel,
      reason,
      ...(drop === undefined || drop.count === 0 ? {} : { droppedSince: drop.count }),
    });
  }
}
