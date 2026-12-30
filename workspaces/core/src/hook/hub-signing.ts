import { CommonConfig } from '../config/common.config.ts';
import { deployment } from '../config/deployment.ts';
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
 *
 * Signing and checking run on WebCrypto (`crypto.subtle`), which every runtime has (Node.js, Bun,
 * Deno, Cloudflare Workers, Vercel Edge) and which is async only, so `sign`, `open`, `signReport`,
 * `openReport` and `keyIdOf` return promises. The signatures are the same as before: a service on
 * an older core checks what a newer one signs.
 * @see RFC 8032 5.1
 * @see W3C WebCryptoAPI
 */
export interface HubSigning {
  /**
   * The keys an area checks its downstream messages with: `own` (the area's own keys) when it has
   * a current key, else `HUB_VERIFY_KEY` / `HUB_PREVIOUS_VERIFY_KEY` when set, else
   * `HUB_SIGNING_KEY` / `HUB_PREVIOUS_SIGNING_KEY`; none while the config is not loaded.
   * A PEM is checked by its form here (an Ed25519 key in PKCS #8 or SPKI); its bytes are read by
   * the first `sign`, `open` or `keyIdOf`.
   * @throws {DeveloperError} `leyyo.core.hub.signing-key-short` for an HMAC key under 32 bytes,
   * `leyyo.core.hub.signing-key-invalid` for a PEM that is not an Ed25519 key.
   */
  keysOf(own?: HubSigningKeys): HubSigningKeys;
  /**
   * `data` with its signature for `channel` (`$signature`), signed with the current key of `keys`
   * (`HUB_SIGNING_KEY` by default): what a central application sends down. An Ed25519 private key
   * signs with Ed25519 (`sig`), a shared key with HMAC-SHA256 (`mac`).
   * @throws {DeveloperError} (rejects) `leyyo.core.hub.no-signing-key` without a key,
   * `leyyo.core.hub.public-signing-key` for a public key, `leyyo.core.hub.signing-key-short` for an
   * HMAC key under 32 bytes, `leyyo.core.hub.signing-key-invalid` for a PEM that is not an Ed25519
   * key.
   */
  sign<T extends object>(
    channel: string,
    data: T,
    keys?: HubSigningKeys,
    now?: number,
  ): Promise<T & { readonly $signature: HubSignature }>;
  /**
   * Checks a message of `channel`: without a key every message is taken (its signature, if any,
   * removed); with one only a message signed with the current or the previous key, within the age,
   * and not seen before. A message is seen by what its signature covers (the channel, the version,
   * the time, the key id and the payload), never by the spelling of the signature, so a signature
   * written another way (padding, the base64 alphabet, characters outside it) is still a replay.
   * Never rejects for the message's sake: a refusal names its reason.
   * `reader` tells apart those of one pod that each get the message of a channel (one consumer
   * hears it for every pod, another for the service): it is a replay only for the one that saw it.
   */
  open(
    channel: string,
    data: unknown,
    keys: HubSigningKeys,
    now?: number,
    reader?: string,
  ): Promise<HubOpened>;
  /**
   * Whether a command needs a key: in production (`deployment.environment`, which is `production`
   * until `DEPLOY_ENV` or `NODE_ENV` states the environment) outside local runs (`IS_LOCAL`).
   * There a service without a key refuses every command (`openCommand`) instead of trusting
   * whoever can publish on the transport.
   */
  readonly isKeyRequired: boolean;
  /**
   * Checks a command of `channel` (a downstream message of the hub, a scheduler command): as
   * `open`, but without a key a command is refused as `unsigned` where a key is required
   * (`isKeyRequired`). What services send up (`openReport`) and a relay that takes unsigned
   * messages on purpose use `open`.
   */
  openCommand(
    channel: string,
    data: unknown,
    keys: HubSigningKeys,
    now?: number,
    reader?: string,
  ): Promise<HubOpened>;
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
   * @throws {DeveloperError} (rejects) `leyyo.core.hub.signing-key-short` for a key under 32 bytes.
   */
  signReport<T extends object>(channel: string, data: T, now?: number): Promise<T>;
  /**
   * Sends what a service reports up (`transport.send(channel, data)`), signed as `signReport`
   * signs it: at once without `HUB_REPORT_KEY`, as before signing was async, else once it is
   * signed. Returns what the send returns, or a promise of it.
   * @throws {DeveloperError} (rejects) `leyyo.core.hub.signing-key-short` for a key under 32 bytes.
   */
  sendReport(
    transport: { send(channel: string, data: unknown): unknown },
    channel: string,
    data: object,
    now?: number,
  ): unknown;
  /**
   * Checks what a service sent up, on the central side, with the report keys: as `open` with
   * `reportKeysOf()`.
   */
  openReport(channel: string, data: unknown, now?: number): Promise<HubOpened>;
  /**
   * The id of a key, as signatures carry it; an Ed25519 private key and its public key have the
   * same id. Reading the key also checks it fully, so the hub calls it at start.
   * @throws {DeveloperError} (rejects) `leyyo.core.hub.signing-key-short`,
   * `leyyo.core.hub.signing-key-invalid`.
   */
  keyIdOf(secret: string): Promise<string>;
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
  | { readonly kind: 'hmac'; readonly key: CryptoKey; readonly id: string }
  | {
      readonly kind: 'ed25519';
      readonly signer: CryptoKey | undefined;
      readonly verifier: CryptoKey;
      readonly id: string;
    };

/** A PEM key read by its form: its DER bytes and whether it is a private key. */
interface PemKey {
  readonly der: Uint8Array<ArrayBuffer>;
  readonly isPrivate: boolean;
}

/** The algorithm identifiers (DER of the OID) a PEM key may name, to tell which kind it is. */
const KEY_TYPES: readonly (readonly [string, readonly number[]])[] = [
  ['ed25519', [0x06, 0x03, 0x2b, 0x65, 0x70]],
  ['ed448', [0x06, 0x03, 0x2b, 0x65, 0x71]],
  ['x25519', [0x06, 0x03, 0x2b, 0x65, 0x6e]],
  ['x448', [0x06, 0x03, 0x2b, 0x65, 0x6f]],
  ['rsa', [0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01]],
  ['rsa-pss', [0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0a]],
  ['ec', [0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01]],
  ['dsa', [0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x38, 0x04, 0x01]],
];

const ED25519 = { name: 'Ed25519' } as const;
const HMAC_SHA256 = { name: 'HMAC', hash: 'SHA-256' } as const;
const encoder = new TextEncoder();

class HubSigningImpl implements HubSigning {
  /**
   * The messages seen, by the SHA-256 of what their signature covers, with when they may be
   * forgotten (their signature expired then).
   */
  private readonly _seen = new Map<string, number>();
  private _seenDropLoggedAt: number | undefined;
  private readonly _keys = new Map<string, Promise<HubKey>>();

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

  async sign<T extends object>(
    channel: string,
    data: T,
    keys?: HubSigningKeys,
    now: number = Date.now(),
  ): Promise<T & { readonly $signature: HubSignature }> {
    const secret = (keys ?? { current: this._settings()?.signingKey }).current;
    if (secret === undefined || secret === '') {
      throw new DeveloperError('leyyo.core.hub.no-signing-key', 'There is no key to sign with', {
        channel,
        hint: 'A hub message is signed with the current key of its area, or HUB_SIGNING_KEY.',
        fix: 'Set HUB_SIGNING_KEY (an Ed25519 private key in PEM), or pass the keys: await hubSigning.sign(channel, data, { current }).',
      });
    }
    const key = await this._keyOf(secret);
    const payload = this._payloadOf(data);
    const at = now;
    if (key.kind === 'hmac') {
      const $signature: HubSignature = {
        keyId: key.id,
        at,
        mac: await this._mac(key.key, this._textOf('leyyo.hub.v1', channel, payload, at, key.id)),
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
    const signed = await crypto.subtle.sign(ED25519, key.signer, encoder.encode(text));
    const $signature: HubSignature = { keyId: key.id, at, sig: this._toBase64Url(signed) };
    return { ...data, $signature };
  }

  async open(
    channel: string,
    data: unknown,
    keys: HubSigningKeys,
    now: number = Date.now(),
    reader = '',
  ): Promise<HubOpened> {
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
    const candidates = await Promise.all(
      [keys.current, keys.previous]
        .filter((k): k is string => k !== undefined && k !== '')
        .map((k) => this._keyOf(k)),
    );
    const key = candidates.find((k) => k.id === keyId);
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
    let text: string;
    let isValid: boolean;
    try {
      text = this._textOf(
        key.kind === 'hmac' ? 'leyyo.hub.v1' : 'leyyo.hub.ed25519.v1',
        channel,
        payload,
        at,
        keyId,
      );
      isValid =
        key.kind === 'hmac'
          ? this._isSameText(given, await this._mac(key.key, text))
          : await crypto.subtle.verify(
              ED25519,
              key.verifier,
              this._fromBase64Url(given),
              encoder.encode(text),
            );
    } catch {
      // A payload too deep for the canonical form.
      return { ok: false, reason: 'malformed' };
    }
    if (!isValid) {
      return { ok: false, reason: 'bad-signature' };
    }
    // Keyed by what the signature fixes, not by its text: the decoder skips characters outside
    // the alphabet and padding, so `sig + '='` or `sig + '.'` checks as the same signature, and a
    // runtime's Ed25519 check may take another encoding of it (review 01c-01).
    if (!this._remember(`${reader}\u0000${await this._digestOf(text)}`, at + maxAgeMs, now)) {
      return { ok: false, reason: 'replayed' };
    }
    return { ok: true, data: payload, isSigned: true };
  }

  get isKeyRequired(): boolean {
    const isLocal = config.isLoaded && config.get(CommonConfig).isLocal;
    return !isLocal && deployment.environment === 'production';
  }

  async openCommand(
    channel: string,
    data: unknown,
    keys: HubSigningKeys,
    now: number = Date.now(),
    reader?: string,
  ): Promise<HubOpened> {
    if (keys.current === undefined && this.isKeyRequired) {
      return { ok: false, reason: 'unsigned' };
    }
    return this.open(channel, data, keys, now, reader);
  }

  reportKeysOf(): HubSigningKeys {
    // Never HUB_SIGNING_KEY in its place: a service must not hold the key of the commands.
    return this._reportKeys(this._settings());
  }

  async signReport<T extends object>(
    channel: string,
    data: T,
    now: number = Date.now(),
  ): Promise<T> {
    const keys = this.reportKeysOf();
    if (keys.current === undefined || !isPlainObject(data)) {
      return data;
    }
    return this.sign(channel, data, keys, now);
  }

  sendReport(
    transport: { send(channel: string, data: unknown): unknown },
    channel: string,
    data: object,
    now: number = Date.now(),
  ): unknown {
    if (this.reportKeysOf().current === undefined || !isPlainObject(data)) {
      return transport.send(channel, data);
    }
    return this.signReport(channel, data, now).then((signed) => transport.send(channel, signed));
  }

  openReport(channel: string, data: unknown, now: number = Date.now()): Promise<HubOpened> {
    return this.open(channel, data, this.reportKeysOf(), now);
  }

  async keyIdOf(secret: string): Promise<string> {
    return (await this._keyOf(secret)).id;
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
   * A key that fails to read is not kept, so it is read (and refused) again.
   * @throws {DeveloperError} (rejects) `leyyo.core.hub.signing-key-invalid`,
   * `leyyo.core.hub.signing-key-short`.
   */
  private _keyOf(text: string): Promise<HubKey> {
    let key = this._keys.get(text);
    if (key === undefined) {
      key = this._readKey(text);
      if (this._keys.size >= 16) {
        this._keys.clear();
      }
      this._keys.set(text, key);
      key.catch(() => {
        this._keys.delete(text);
      });
    }
    return key;
  }

  /** Imports a key into WebCrypto and computes its id. */
  private async _readKey(text: string): Promise<HubKey> {
    if (!this.isKeyPair(text)) {
      this._check(text);
      const key = await crypto.subtle.importKey('raw', encoder.encode(text), HMAC_SHA256, false, [
        'sign',
      ]);
      return { kind: 'hmac', key, id: await this._idOf(encoder.encode(text)) };
    }
    const pem = this._pemOf(text);
    let signer: CryptoKey | undefined;
    let verifier: CryptoKey;
    try {
      if (pem.isPrivate) {
        signer = await crypto.subtle.importKey('pkcs8', pem.der, ED25519, true, ['sign']);
        // WebCrypto gives the public key of a private one through its JWK (`x`).
        const { x } = await crypto.subtle.exportKey('jwk', signer);
        verifier = await crypto.subtle.importKey(
          'jwk',
          { kty: 'OKP', crv: 'Ed25519', ...(x === undefined ? {} : { x }) },
          ED25519,
          true,
          ['verify'],
        );
      } else {
        verifier = await crypto.subtle.importKey('spki', pem.der, ED25519, true, ['verify']);
      }
    } catch (e) {
      throw this._invalid(e, 'ed25519');
    }
    const spki = new Uint8Array(await crypto.subtle.exportKey('spki', verifier));
    return { kind: 'ed25519', signer, verifier, id: await this._idOf(spki) };
  }

  /** The id of a key: the first 16 hex characters of the SHA-256 of its bytes. */
  private async _idOf(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return [...digest.subarray(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  /**
   * Reads a PEM by its form: one block of `PRIVATE KEY` (PKCS #8) or `PUBLIC KEY` (SPKI) whose
   * algorithm is Ed25519. An environment variable often carries its line breaks as `\n`.
   * @throws {DeveloperError} `leyyo.core.hub.signing-key-invalid`.
   */
  private _pemOf(text: string): PemKey {
    const pem = text.replaceAll('\\n', '\n');
    const match = /-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/.exec(pem);
    let der: Uint8Array<ArrayBuffer>;
    try {
      der = this._fromBase64Url(match?.[2]?.replace(/\s+/g, '') ?? '', true);
    } catch (e) {
      throw this._invalid(e);
    }
    const label = match?.[1];
    const type = KEY_TYPES.find(([, oid]) => this._startsWithin(der, oid))?.[0];
    if ((label !== 'PRIVATE KEY' && label !== 'PUBLIC KEY') || type !== 'ed25519') {
      throw this._invalid(undefined, type);
    }
    return { der, isPrivate: label === 'PRIVATE KEY' };
  }

  /** Whether `bytes` holds `part` among its first 32 bytes, where a key names its algorithm. */
  private _startsWithin(bytes: Uint8Array, part: readonly number[]): boolean {
    const last = Math.min(bytes.length - part.length, 32);
    for (let at = 0; at <= last; at += 1) {
      if (part.every((b, index) => bytes[at + index] === b)) {
        return true;
      }
    }
    return false;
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
    const a = encoder.encode(given);
    const b = encoder.encode(wanted);
    if (a.length !== b.length) {
      return false;
    }
    let diff = 0;
    for (let index = 0; index < a.length; index += 1) {
      diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
    }
    return diff === 0;
  }

  /** Bytes as base64url without padding. */
  private _toBase64Url(bytes: ArrayBuffer): string {
    let binary = '';
    for (const byte of new Uint8Array(bytes)) {
      binary += String.fromCharCode(byte);
    }
    return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  }

  /**
   * The bytes of base64 or base64url. Like Node.js's `Buffer`, it skips characters outside the
   * alphabet, so a damaged signature fails its check instead of being malformed; `isStrict`
   * refuses them (a PEM).
   * @throws {DeveloperError} `leyyo.core.hub.signing-key-invalid` for a strict text that is no base64.
   */
  private _fromBase64Url(text: string, isStrict = false): Uint8Array<ArrayBuffer> {
    const plain = text.replaceAll('-', '+').replaceAll('_', '/').replace(/=+$/, '');
    const clean = plain.replace(/[^A-Za-z0-9+/]/g, '');
    if (isStrict && (clean !== plain || clean === '')) {
      throw this._invalid(undefined);
    }
    const usable = clean.length % 4 === 1 ? clean.slice(0, -1) : clean;
    const binary = atob(usable + '='.repeat((4 - (usable.length % 4)) % 4));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  }

  /** Whether a message is new; it is kept until it expires (at most `MAX_SEEN` of them). */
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

  /**
   * The HMAC of the text a signature covers (`_textOf` with `leyyo.hub.v1`).
   * @see RFC 2104
   */
  private async _mac(key: CryptoKey, text: string): Promise<string> {
    return this._toBase64Url(await crypto.subtle.sign(HMAC_SHA256, key, encoder.encode(text)));
  }

  /** The SHA-256 of what a signature covers, base64url: the key of the replay check. */
  private async _digestOf(text: string): Promise<string> {
    return this._toBase64Url(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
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

  /**
   * Refuses a key it cannot use: an HMAC key too short, a PEM that is not an Ed25519 key by its
   * form.
   */
  private _check(secret: string | undefined): void {
    if (secret === undefined || secret === '') {
      return;
    }
    if (this.isKeyPair(secret)) {
      this._pemOf(secret);
      return;
    }
    if (encoder.encode(secret).length >= MIN_HUB_KEY_BYTES) {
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

/** Signs and checks the messages of the hub: `await hubSigning.sign('logger.levels-changed', data)`. */
export const hubSigning: HubSigning = new HubSigningImpl();
