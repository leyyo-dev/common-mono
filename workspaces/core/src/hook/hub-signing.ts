import {
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  sign as signBytes,
  timingSafeEqual,
  verify as verifyBytes,
  type KeyObject,
} from 'node:crypto';
import { config } from '../config/engine.ts';
import { HubConfig, DEFAULT_SIGNATURE_MAX_AGE_MS } from '../config/hub.config.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { isPlainObject } from '../constants.ts';
import { logger } from '../log/logger.ts';

const log = logger.named('leyyo.core.HubSigning');

/** The field of a hub message that carries its signature. */
export const HUB_SIGNATURE_FIELD = '$signature';

/** The shortest key a hub message is signed with, in bytes. */
export const MIN_HUB_KEY_BYTES = 32;

/**
 * The signature of a hub message (`$signature` of its data) with a shared key: who signed it with
 * which key and when, and the HMAC-SHA256 of the channel, the version, the time, the key and the
 * payload.
 * @see RFC 2104
 */
export interface HubMacSignature {
  /** The id of the key: the first 16 hex characters of its SHA-256, so it names it and can rotate. */
  readonly keyId: string;
  /** When it was signed, milliseconds since the epoch. */
  readonly at: number;
  /** The HMAC-SHA256, base64url. */
  readonly mac: string;
}

/**
 * The signature of a hub message with an Ed25519 key pair: signed with the private key, which
 * only the central application holds, and checked with the public key, which cannot sign.
 * @see RFC 8032 5.1
 */
export interface HubEd25519Signature {
  /** The id of the key pair: the first 16 hex characters of the SHA-256 of its public key (DER). */
  readonly keyId: string;
  /** When it was signed, milliseconds since the epoch. */
  readonly at: number;
  /** The Ed25519 signature, base64url. */
  readonly sig: string;
}

/** The signature of a hub message: an HMAC with a shared key, or Ed25519 with a key pair. */
export type HubSignature = HubMacSignature | HubEd25519Signature;

/**
 * The keys of an area: the current one, and the one before it while a rotation runs. A key is a
 * shared HMAC secret (32 bytes or more), or an Ed25519 key in PEM: the private key signs (and
 * checks, through its public key), the public key only checks.
 */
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
 * whatever the transport. The signature covers the channel, the version of the data, the time of
 * the signature, the key id and the payload as canonical JSON (keys sorted), so a message can be
 * neither changed, nor replayed on another channel, nor replayed after `HUB_SIGNATURE_MAX_AGE_MS`.
 * With an Ed25519 key pair the services hold only the public key (`HUB_VERIFY_KEY`), so none of
 * them can forge a command; with a shared HMAC key every holder could.
 */
export interface HubSigning {
  /**
   * The keys an area checks its downstream messages with: `own` (the area's own keys) when it has
   * a current key, else `HUB_VERIFY_KEY` / `HUB_PREVIOUS_VERIFY_KEY` when set, else
   * `HUB_SIGNING_KEY` / `HUB_PREVIOUS_SIGNING_KEY`; none while the config is not loaded.
   * @throws {DeveloperError} `leyyo.core.hub.signing-key-short` for an HMAC key under 32 bytes,
   * `leyyo.core.hub.signing-key-invalid` for a PEM that is not an Ed25519 key.
   */
  keysOf(own?: HubSigningKeys): HubSigningKeys;
  /**
   * `data` with its signature for `channel` (`$signature`), signed with the current key of `keys`
   * (`HUB_SIGNING_KEY` by default): what a central application sends down. An Ed25519 private key
   * signs with Ed25519 (`sig`), a shared key with HMAC-SHA256 (`mac`).
   * @throws {DeveloperError} `leyyo.core.hub.no-signing-key` without a key,
   * `leyyo.core.hub.public-signing-key` for a public key, `leyyo.core.hub.signing-key-short` for an
   * HMAC key under 32 bytes, `leyyo.core.hub.signing-key-invalid` for a PEM that is not an Ed25519
   * key.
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
  /**
   * The id of a key, as signatures carry it; an Ed25519 private key and its public key have the
   * same id.
   */
  keyIdOf(secret: string): string;
  /** Whether a key is an Ed25519 key (a PEM), not a shared HMAC secret. */
  isKeyPair(key: string): boolean;
  /** Forgets the signatures seen. Only for tests. */
  $testReset(): void;
}

/**
 * How many signatures are kept to refuse replays; the expired go first. Above it the oldest live
 * ones go too, which a replay of them could pass, so that is logged (at most once a minute).
 */
const MAX_SEEN = 100_000;
/** How often dropping live signatures is logged at most. */
const SEEN_DROP_LOG_INTERVAL_MS = 60_000;

/** A key as the signing reads it: a shared secret, or an Ed25519 key. */
type HubKey =
  | { readonly kind: 'hmac'; readonly secret: string; readonly id: string }
  | {
      readonly kind: 'ed25519';
      readonly signer: KeyObject | undefined;
      readonly verifier: KeyObject;
      readonly id: string;
    };

class HubSigningImpl implements HubSigning {
  /** The MACs seen, with when they may be forgotten (their signature expired then). */
  private readonly _seen = new Map<string, number>();
  private _seenDropLoggedAt: number | undefined;
  private readonly _keys = new Map<string, HubKey>();

  keysOf(own?: HubSigningKeys): HubSigningKeys {
    const keys =
      own?.current !== undefined && own.current !== ''
        ? own
        : (() => {
            const settings = this._settings();
            return settings?.verifyKey !== undefined && settings.verifyKey !== ''
              ? { current: settings.verifyKey, previous: settings.previousVerifyKey }
              : { current: settings?.signingKey, previous: settings?.previousSigningKey };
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
    const secret = (keys ?? { current: this._settings()?.signingKey }).current;
    if (secret === undefined || secret === '') {
      throw new DeveloperError('leyyo.core.hub.no-signing-key', 'There is no key to sign with', {
        channel,
        hint: 'A hub message is signed with the current key of its area, or HUB_SIGNING_KEY.',
        fix: 'Set HUB_SIGNING_KEY (an Ed25519 private key in PEM), or pass the keys: hubSigning.sign(channel, data, { current }).',
      });
    }
    const key = this._keyOf(secret);
    const payload = this._payloadOf(data);
    const at = now;
    if (key.kind === 'hmac') {
      const $signature: HubSignature = {
        keyId: key.id,
        at,
        mac: this._mac(key.secret, channel, payload, at, key.id),
      };
      return { ...data, $signature };
    }
    if (key.signer === undefined) {
      throw new DeveloperError(
        'leyyo.core.hub.public-signing-key',
        'A public key cannot sign a hub message',
        {
          channel,
          keyId: key.id,
          hint: 'The public key of an Ed25519 pair only checks signatures; the services hold it so none of them can sign a command.',
          fix: 'Give the central application the private key of the pair (HUB_SIGNING_KEY, PEM) and the services its public key (HUB_VERIFY_KEY).',
        },
      );
    }
    const text = this._textOf('leyyo.hub.ed25519.v1', channel, payload, at, key.id);
    const sig = signBytes(null, Buffer.from(text), key.signer).toString('base64url');
    const $signature: HubSignature = { keyId: key.id, at, sig };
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
      (typeof signature['mac'] !== 'string' && typeof signature['sig'] !== 'string')
    ) {
      return { ok: false, reason: 'malformed' };
    }
    const keyId = signature['keyId'];
    const at = signature['at'];
    const key = [keys.current, keys.previous]
      .filter((k): k is string => k !== undefined && k !== '')
      .map((k) => this._keyOf(k))
      .find((k) => k.id === keyId);
    if (key === undefined) {
      return { ok: false, reason: 'unknown-key' };
    }
    const maxAgeMs = this._settings()?.signatureMaxAgeMs ?? DEFAULT_SIGNATURE_MAX_AGE_MS;
    if (Math.abs(now - at) > maxAgeMs) {
      return { ok: false, reason: 'expired' };
    }
    // A key of one kind never takes a signature of the other: no downgrade to a shared key.
    const given = key.kind === 'hmac' ? signature['mac'] : signature['sig'];
    if (typeof given !== 'string') {
      return { ok: false, reason: 'malformed' };
    }
    let isValid: boolean;
    try {
      isValid =
        key.kind === 'hmac'
          ? this._isSameText(given, this._mac(key.secret, channel, payload, at, keyId))
          : verifyBytes(
              null,
              Buffer.from(this._textOf('leyyo.hub.ed25519.v1', channel, payload, at, keyId)),
              key.verifier,
              Buffer.from(given, 'base64url'),
            );
    } catch {
      // A payload too deep for the canonical form.
      return { ok: false, reason: 'malformed' };
    }
    if (!isValid) {
      return { ok: false, reason: 'bad-signature' };
    }
    if (!this._remember(`${channel}\u0000${given}`, at + maxAgeMs, now)) {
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
    return this._keyOf(secret).id;
  }

  isKeyPair(key: string): boolean {
    return key.includes('-----BEGIN');
  }

  $testReset(): void {
    this._seen.clear();
    this._seenDropLoggedAt = undefined;
    this._keys.clear();
  }

  /**
   * Reads a key once: a PEM is an Ed25519 key (private or public), anything else a shared secret.
   * @throws {DeveloperError} `leyyo.core.hub.signing-key-invalid`, `leyyo.core.hub.signing-key-short`.
   */
  private _keyOf(text: string): HubKey {
    let key = this._keys.get(text);
    if (key !== undefined) {
      return key;
    }
    if (this.isKeyPair(text)) {
      // An environment variable often carries the line breaks of a PEM as `\n`.
      const pem = text.replaceAll('\\n', '\n');
      let signer: KeyObject | undefined;
      let verifier: KeyObject;
      try {
        if (pem.includes('PRIVATE KEY')) {
          signer = createPrivateKey(pem);
          verifier = createPublicKey(signer);
        } else {
          verifier = createPublicKey(pem);
        }
      } catch (e) {
        throw this._invalid(e);
      }
      if (verifier.asymmetricKeyType !== 'ed25519') {
        throw this._invalid(undefined, verifier.asymmetricKeyType);
      }
      const der = verifier.export({ type: 'spki', format: 'der' });
      const id = createHash('sha256').update(der).digest('hex').slice(0, 16);
      key = { kind: 'ed25519', signer, verifier, id };
    } else {
      this._check(text);
      key = {
        kind: 'hmac',
        secret: text,
        id: createHash('sha256').update(text).digest('hex').slice(0, 16),
      };
    }
    if (this._keys.size >= 16) {
      this._keys.clear();
    }
    this._keys.set(text, key);
    return key;
  }

  /** The error of a PEM that is not an Ed25519 key. */
  private _invalid(cause: unknown, type?: string): DeveloperError {
    return new DeveloperError(
      'leyyo.core.hub.signing-key-invalid',
      'A hub key in PEM is not an Ed25519 key',
      {
        ...(type === undefined ? {} : { type }),
        ...(cause === undefined ? {} : { cause }),
        hint: 'A PEM key of the hub is an Ed25519 key: the central application signs with its private key, the services check with its public key.',
        fix: 'Create a pair with `openssl genpkey -algorithm ed25519 -out hub.pem` and `openssl pkey -in hub.pem -pubout`; set the private key as HUB_SIGNING_KEY and the public one as HUB_VERIFY_KEY.',
      },
    );
  }

  /** Compares two texts in constant time. */
  private _isSameText(given: string, wanted: string): boolean {
    const a = Buffer.from(given);
    const b = Buffer.from(wanted);
    return a.length === b.length && timingSafeEqual(a, b);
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
      let liveDropped = 0;
      for (const [seen, until] of this._seen) {
        if (until < now || this._seen.size > MAX_SEEN) {
          liveDropped += until < now ? 0 : 1;
          this._seen.delete(seen);
        } else {
          break;
        }
      }
      if (liveDropped > 0) {
        this._warnSeenDropped(liveDropped, now);
      }
    }
    return true;
  }

  /** Logs, at most once a minute, that live signatures left the replay check. */
  private _warnSeenDropped(count: number, now: number): void {
    if (
      this._seenDropLoggedAt !== undefined &&
      now - this._seenDropLoggedAt < SEEN_DROP_LOG_INTERVAL_MS
    ) {
      return;
    }
    this._seenDropLoggedAt = now;
    log.warn('hub replay check is full; signatures still valid were forgotten', {
      kept: MAX_SEEN,
      dropped: count,
      fix: 'Lower HUB_SIGNATURE_MAX_AGE_MS, so signatures expire sooner, or spread the messages over more instances.',
    });
  }

  /** The HMAC over everything a message must not change. */
  private _mac(
    secret: string,
    channel: string,
    payload: unknown,
    at: number,
    keyId: string,
  ): string {
    const text = this._textOf('leyyo.hub.v1', channel, payload, at, keyId);
    return createHmac('sha256', secret).update(text).digest('base64url');
  }

  /** The text a signature covers; `scheme` keeps the two kinds of signature apart. */
  private _textOf(
    scheme: string,
    channel: string,
    payload: unknown,
    at: number,
    keyId: string,
  ): string {
    const version =
      isPlainObject(payload) && typeof payload['version'] === 'number' ? payload['version'] : null;
    return JSON.stringify([scheme, channel, version, at, keyId, this._canonical(payload)]);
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

  /** Refuses a key it cannot use: an HMAC key too short, a PEM that is not an Ed25519 key. */
  private _check(secret: string | undefined): void {
    if (secret === undefined || secret === '') {
      return;
    }
    if (this.isKeyPair(secret)) {
      this._keyOf(secret);
      return;
    }
    if (Buffer.byteLength(secret, 'utf8') >= MIN_HUB_KEY_BYTES) {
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
