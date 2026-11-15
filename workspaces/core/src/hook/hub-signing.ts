import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config/engine.ts';
import { HubConfig, DEFAULT_SIGNATURE_MAX_AGE_MS } from '../config/hub.config.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { isPlainObject } from '../constants.ts';

/** The field of a hub message that carries its signature. */
export const HUB_SIGNATURE_FIELD = '$signature';

/** The shortest key a hub message is signed with, in bytes. */
export const MIN_HUB_KEY_BYTES = 32;

/**
 * The signature of a hub message (`$signature` of its data): who signed it with which key and
 * when, and the HMAC-SHA256 of the channel, the version, the time, the key and the payload.
 */
export interface HubSignature {
  /** The id of the key: the first 16 hex characters of its SHA-256, so it names it and can rotate. */
  readonly keyId: string;
  /** When it was signed, milliseconds since the epoch. */
  readonly at: number;
  /** The HMAC-SHA256, base64url. */
  readonly mac: string;
}

/** The keys of an area: the current one, and the one before it while a rotation runs. */
export interface HubSigningKeys {
  readonly current?: string | undefined;
  readonly previous?: string | undefined;
}

/** Why a hub message was dropped. */
export type HubRefusal =
  'unsigned' | 'malformed' | 'unknown-key' | 'expired' | 'bad-signature' | 'replayed';

/** The outcome of `hubSigning.open`: the data without its signature, or why it was refused. */
export type HubOpened =
  | { readonly ok: true; readonly data: unknown; readonly isSigned: boolean }
  | { readonly ok: false; readonly reason: HubRefusal };

/**
 * Signs and checks the downstream messages of the hub (`docs/hooks.md` of leyyo/common-mono,
 * section 6.12), so only who holds the key can change levels, watched errors or config values,
 * whatever the transport. The MAC covers the channel, the version of the data, the time of the
 * signature, the key id and the payload as canonical JSON (keys sorted), so a message can be
 * neither changed, nor replayed on another channel, nor replayed after `HUB_SIGNATURE_MAX_AGE_MS`.
 */
export interface HubSigning {
  /**
   * The keys of an area: `own` (the area's own keys) when it has a current key, else
   * `HUB_SIGNING_KEY` / `HUB_PREVIOUS_SIGNING_KEY`; none while the config is not loaded.
   * @throws {DeveloperError} `leyyo.core.hub.signing-key-short` for a key under 32 bytes.
   */
  keysOf(own?: HubSigningKeys): HubSigningKeys;
  /**
   * `data` with its signature for `channel` (`$signature`), signed with the current key of `keys`
   * (`HUB_SIGNING_KEY` by default): what a central application sends down.
   * @throws {DeveloperError} `leyyo.core.hub.no-signing-key` without a key,
   * `leyyo.core.hub.signing-key-short` for a key under 32 bytes.
   */
  sign<T extends object>(
    channel: string,
    data: T,
    keys?: HubSigningKeys,
    now?: number,
  ): T & { readonly $signature: HubSignature };
  /**
   * Checks a message of `channel`: without a key every message is taken (its signature, if any,
   * removed); with one only a message signed with the current or the previous key, within the age,
   * and not seen before. Never throws for the message's sake: a refusal names its reason.
   */
  open(channel: string, data: unknown, keys: HubSigningKeys, now?: number): HubOpened;
  /**
   * The keys of what services send up: `HUB_REPORT_KEY` and `HUB_PREVIOUS_REPORT_KEY`; none while
   * the config is not loaded.
   * @throws {DeveloperError} `leyyo.core.hub.signing-key-short` for a key under 32 bytes.
   */
  reportKeysOf(): HubSigningKeys;
  /**
   * `data` signed for `channel` with `HUB_REPORT_KEY` when it is set, as it is otherwise: what a
   * service sends up (its events, declarations, endpoints, resync requests). The hub, the hook
   * sets and the call endpoints sign with it on their own.
   * @throws {DeveloperError} `leyyo.core.hub.signing-key-short` for a key under 32 bytes.
   */
  signReport<T extends object>(channel: string, data: T, now?: number): T;
  /**
   * Checks what a service sent up, on the central side, with the report keys: as `open` with
   * `reportKeysOf()`.
   */
  openReport(channel: string, data: unknown, now?: number): HubOpened;
  /** The id of a key, as signatures carry it. */
  keyIdOf(secret: string): string;
  /** Forgets the signatures seen. Only for tests. */
  $testReset(): void;
}

/** How many signatures are kept to refuse replays; the oldest go first. */
const MAX_SEEN = 10_000;

class HubSigningImpl implements HubSigning {
  /** The MACs seen, with when they may be forgotten (their signature expired then). */
  private readonly _seen = new Map<string, number>();
  private readonly _keyIds = new Map<string, string>();

  keysOf(own?: HubSigningKeys): HubSigningKeys {
    const keys =
      own?.current !== undefined && own.current !== ''
        ? own
        : (() => {
            const settings = this._settings();
            return { current: settings?.signingKey, previous: settings?.previousSigningKey };
          })();
    this._check(keys.current);
    this._check(keys.previous);
    return {
      ...(keys.current === undefined || keys.current === '' ? {} : { current: keys.current }),
      ...(keys.previous === undefined || keys.previous === '' ? {} : { previous: keys.previous }),
    };
  }

  sign<T extends object>(
    channel: string,
    data: T,
    keys?: HubSigningKeys,
    now: number = Date.now(),
  ): T & { readonly $signature: HubSignature } {
    const secret = (keys ?? this.keysOf()).current;
    if (secret === undefined || secret === '') {
      throw new DeveloperError('leyyo.core.hub.no-signing-key', 'There is no key to sign with', {
        channel,
        hint: 'A hub message is signed with the current key of its area, or HUB_SIGNING_KEY.',
        fix: 'Set HUB_SIGNING_KEY (32 bytes or more), or pass the keys: hubSigning.sign(channel, data, { current }).',
      });
    }
    this._check(secret);
    const payload = this._payloadOf(data);
    const keyId = this.keyIdOf(secret);
    const $signature: HubSignature = {
      keyId,
      at: now,
      mac: this._mac(secret, channel, payload, now, keyId),
    };
    return { ...data, $signature };
  }

  open(channel: string, data: unknown, keys: HubSigningKeys, now: number = Date.now()): HubOpened {
    const record = isPlainObject(data) ? data : undefined;
    const signature = record?.[HUB_SIGNATURE_FIELD];
    const payload = record === undefined ? data : this._payloadOf(record);
    if (keys.current === undefined) {
      return { ok: true, data: payload, isSigned: false };
    }
    if (signature === undefined) {
      return { ok: false, reason: 'unsigned' };
    }
    if (
      !isPlainObject(signature) ||
      typeof signature['keyId'] !== 'string' ||
      typeof signature['at'] !== 'number' ||
      !Number.isFinite(signature['at']) ||
      typeof signature['mac'] !== 'string'
    ) {
      return { ok: false, reason: 'malformed' };
    }
    const { keyId, at, mac } = signature as unknown as HubSignature;
    const secret = [keys.current, keys.previous].find(
      (k) => k !== undefined && this.keyIdOf(k) === keyId,
    );
    if (secret === undefined) {
      return { ok: false, reason: 'unknown-key' };
    }
    const maxAgeMs = this._settings()?.signatureMaxAgeMs ?? DEFAULT_SIGNATURE_MAX_AGE_MS;
    if (Math.abs(now - at) > maxAgeMs) {
      return { ok: false, reason: 'expired' };
    }
    let expected: string;
    try {
      expected = this._mac(secret, channel, payload, at, keyId);
    } catch {
      // A payload too deep for the canonical form.
      return { ok: false, reason: 'malformed' };
    }
    const given = Buffer.from(mac);
    const wanted = Buffer.from(expected);
    if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
      return { ok: false, reason: 'bad-signature' };
    }
    if (!this._remember(`${channel}\u0000${mac}`, at + maxAgeMs, now)) {
      return { ok: false, reason: 'replayed' };
    }
    return { ok: true, data: payload, isSigned: true };
  }

  reportKeysOf(): HubSigningKeys {
    // Never HUB_SIGNING_KEY in its place: a service must not hold the key of the commands.
    return this._reportKeys(this._settings());
  }

  signReport<T extends object>(channel: string, data: T, now: number = Date.now()): T {
    const keys = this.reportKeysOf();
    if (keys.current === undefined || !isPlainObject(data)) {
      return data;
    }
    return this.sign(channel, data, keys, now);
  }

  openReport(channel: string, data: unknown, now: number = Date.now()): HubOpened {
    return this.open(channel, data, this.reportKeysOf(), now);
  }

  keyIdOf(secret: string): string {
    let id = this._keyIds.get(secret);
    if (id === undefined) {
      id = createHash('sha256').update(secret).digest('hex').slice(0, 16);
      if (this._keyIds.size >= 16) {
        this._keyIds.clear();
      }
      this._keyIds.set(secret, id);
    }
    return id;
  }

  $testReset(): void {
    this._seen.clear();
    this._keyIds.clear();
  }

  /** Whether a signature is new; it is kept until it expires (at most `MAX_SEEN` of them). */
  private _remember(key: string, expiresAt: number, now: number): boolean {
    const expires = this._seen.get(key);
    if (expires !== undefined && expires >= now) {
      return false;
    }
    this._seen.delete(key);
    this._seen.set(key, expiresAt);
    if (this._seen.size > MAX_SEEN) {
      for (const [seen, until] of this._seen) {
        if (until < now || this._seen.size > MAX_SEEN) {
          this._seen.delete(seen);
        } else {
          break;
        }
      }
    }
    return true;
  }

  /** The HMAC over everything a message must not change. */
  private _mac(
    secret: string,
    channel: string,
    payload: unknown,
    at: number,
    keyId: string,
  ): string {
    const version =
      isPlainObject(payload) && typeof payload['version'] === 'number' ? payload['version'] : null;
    const text = JSON.stringify([
      'leyyo.hub.v1',
      channel,
      version,
      at,
      keyId,
      this._canonical(payload),
    ]);
    return createHmac('sha256', secret).update(text).digest('base64url');
  }

  /** The data without its signature. */
  private _payloadOf(data: object): unknown {
    if (!isPlainObject(data) || !Object.hasOwn(data, HUB_SIGNATURE_FIELD)) {
      return data;
    }
    return Object.fromEntries(Object.entries(data).filter(([key]) => key !== HUB_SIGNATURE_FIELD));
  }

  /** JSON with the keys of every object sorted, so both sides sign the same text. */
  private _canonical(value: unknown): string {
    return JSON.stringify(value, (_key, v: unknown) =>
      isPlainObject(v)
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, v[k]]),
          )
        : v,
    );
  }

  /** Refuses a key too short to sign with. */
  private _check(secret: string | undefined): void {
    if (
      secret === undefined ||
      secret === '' ||
      Buffer.byteLength(secret, 'utf8') >= MIN_HUB_KEY_BYTES
    ) {
      return;
    }
    throw new DeveloperError('leyyo.core.hub.signing-key-short', 'A hub signing key is too short', {
      minBytes: MIN_HUB_KEY_BYTES,
      hint: 'A short HMAC key can be guessed; whoever has it can silence the logs or change config values of every service.',
      fix: 'Use 32 random bytes or more, e.g. `openssl rand -base64 48`, for HUB_SIGNING_KEY and the area keys (HUB_<AREA>_SIGNING_KEY).',
    });
  }

  /** The report keys of the config, checked. */
  private _reportKeys(settings: HubConfig | undefined): HubSigningKeys {
    const current = settings?.reportKey;
    const previous = settings?.previousReportKey;
    this._check(current);
    this._check(previous);
    return {
      ...(current === undefined || current === '' ? {} : { current }),
      ...(previous === undefined || previous === '' ? {} : { previous }),
    };
  }

  private _settings(): HubConfig | undefined {
    return config.isLoaded ? config.get(HubConfig) : undefined;
  }
}

/** Signs and checks the messages of the hub: `hubSigning.sign('logger.levels-changed', data)`. */
export const hubSigning: HubSigning = new HubSigningImpl();
