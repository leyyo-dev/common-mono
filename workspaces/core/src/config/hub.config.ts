import { Config, Secret } from './decorators.ts';
import { Field } from '../pipeline/rules.ts';

/** How old a signed hub message may be by default (`HUB_SIGNATURE_MAX_AGE_MS`): 5 minutes. */
export const DEFAULT_SIGNATURE_MAX_AGE_MS = 300_000;

/** How long one call of the hub to its transport may take by default (`HUB_CALL_TIMEOUT_MS`): 10 seconds. */
export const DEFAULT_HUB_CALL_TIMEOUT_MS = 10_000;

/**
 * The settings of the hub, read from `HUB_*`: the key its downstream messages are signed with
 * (`docs/hooks.md` of leyyo/common-mono, section 6.12) and the key of what services send up. An area may have a key of its own
 * (`HUB_LOGGER_SIGNING_KEY`, ...), in the config section of the area.
 */
@Config('leyyo.core.HubConfig', { prefix: 'HUB' })
export class HubConfig {
  /**
   * `HUB_SIGNING_KEY`: the key the central application signs the downstream messages of the hub
   * with: the private key of an Ed25519 pair in PEM (`\\n` for its line breaks is fine), or a
   * shared HMAC-SHA256 secret of at least 32 bytes. A service sets `HUB_VERIFY_KEY` instead; with
   * a shared secret every service that holds it could forge commands (a warning at start outside
   * local runs).
   * @see RFC 8032
   */
  @Field('leyyo.core.PlainText | undefined')
  @Secret()
  signingKey: string | undefined;
  /**
   * `HUB_PREVIOUS_SIGNING_KEY`: the key before `HUB_SIGNING_KEY`, still accepted while a rotation
   * runs; remove it once every publisher signs with the new key.
   */
  @Field('leyyo.core.PlainText | undefined')
  @Secret()
  previousSigningKey: string | undefined;
  /**
   * `HUB_VERIFY_KEY`: the public key of the central application's Ed25519 pair, in PEM, that a
   * service checks the downstream messages of the hub with; it cannot sign, so no service can
   * forge a command. With it (or `HUB_SIGNING_KEY`), a message without a valid signature is
   * dropped; without either, the messages are taken as they come (a warning at start outside
   * local runs).
   */
  @Field('leyyo.core.PlainText | undefined')
  verifyKey: string | undefined;
  /** `HUB_PREVIOUS_VERIFY_KEY`: the public key before `HUB_VERIFY_KEY`, while a rotation runs. */
  @Field('leyyo.core.PlainText | undefined')
  previousVerifyKey: string | undefined;
  /**
   * `HUB_REPORT_KEY`: the key a service signs what it sends up with (its events, declarations,
   * endpoints, resync requests), at least 32 bytes; the central application checks them with it.
   * Apart from `HUB_SIGNING_KEY`, so a service never holds the key of the commands it takes.
   * Without it, what a service sends up goes unsigned.
   */
  @Field('leyyo.core.PlainText | undefined')
  @Secret()
  reportKey: string | undefined;
  /** `HUB_PREVIOUS_REPORT_KEY`: the report key before `HUB_REPORT_KEY`, while a rotation runs. */
  @Field('leyyo.core.PlainText | undefined')
  @Secret()
  previousReportKey: string | undefined;
  /**
   * `HUB_SIGNATURE_MAX_AGE_MS`: how far the time of a signature may be from now, either way; an
   * older message is a replay and dropped.
   */
  @Field('leyyo.core.Integer')
  signatureMaxAgeMs = DEFAULT_SIGNATURE_MAX_AGE_MS;
  /**
   * `HUB_CALL_TIMEOUT_MS`: how long one call of the hub to its transport or topic source may take
   * (consuming a channel, the resync request, a declaration, subscribing the topics, stopping a
   * consumer). A call that takes longer is logged with its area and channel and the start goes
   * on: a channel or a subscription is tried again in the background, the state comes with the
   * next change. A generous ceiling that only stops waiting forever; `0` turns it off.
   */
  @Field('leyyo.core.Integer')
  callTimeoutMs = DEFAULT_HUB_CALL_TIMEOUT_MS;
}
