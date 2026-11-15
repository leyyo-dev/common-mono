import { Config, Secret } from './decorators.ts';
import { Field } from '../pipeline/rules.ts';

/** How old a signed hub message may be by default (`HUB_SIGNATURE_MAX_AGE_MS`): 5 minutes. */
export const DEFAULT_SIGNATURE_MAX_AGE_MS = 300_000;

/**
 * The settings of the hub, read from `HUB_*`: the key its downstream messages are signed with
 * (`docs/hooks.md` of leyyo/common-mono, section 6.12) and the key of what services send up. An area may have a key of its own
 * (`HUB_LOGGER_SIGNING_KEY`, ...), in the config section of the area.
 */
@Config('leyyo.core.HubConfig', { prefix: 'HUB' })
export class HubConfig {
  /**
   * `HUB_SIGNING_KEY`: the key every downstream message of the hub is signed with (HMAC-SHA256),
   * at least 32 bytes. With it, a message without a valid signature is dropped; without it, the
   * messages are taken as they come (a warning at start outside local runs).
   */
  @Field('text | undefined') @Secret() signingKey: string | undefined;
  /**
   * `HUB_PREVIOUS_SIGNING_KEY`: the key before `HUB_SIGNING_KEY`, still accepted while a rotation
   * runs; remove it once every publisher signs with the new key.
   */
  @Field('text | undefined') @Secret() previousSigningKey: string | undefined;
  /**
   * `HUB_REPORT_KEY`: the key a service signs what it sends up with (its events, declarations,
   * endpoints, resync requests), at least 32 bytes; the central application checks them with it.
   * Apart from `HUB_SIGNING_KEY`, so a service never holds the key of the commands it takes.
   * Without it, what a service sends up goes unsigned.
   */
  @Field('text | undefined') @Secret() reportKey: string | undefined;
  /** `HUB_PREVIOUS_REPORT_KEY`: the report key before `HUB_REPORT_KEY`, while a rotation runs. */
  @Field('text | undefined') @Secret() previousReportKey: string | undefined;
  /**
   * `HUB_SIGNATURE_MAX_AGE_MS`: how far the time of a signature may be from now, either way; an
   * older message is a replay and dropped.
   */
  @Field('integer') signatureMaxAgeMs = DEFAULT_SIGNATURE_MAX_AGE_MS;
}
