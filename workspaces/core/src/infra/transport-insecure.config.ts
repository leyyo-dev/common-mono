import { Field } from '../pipeline/rules.ts';
import type { TransportInsecure } from './transport-policy.ts';

/**
 * The exception of a connection from the transport policy as a part of a driver's config:
 * `@Field(TransportInsecureConfig) insecure!: TransportInsecureConfig` reads
 * `<PREFIX>_INSECURE_REASON`. Unset, the reason is `undefined` and there is no exception.
 */
export class TransportInsecureConfig implements TransportInsecure {
  /** `<PREFIX>_INSECURE_REASON`: why the connection needs no verified TLS. */
  @Field('leyyo.core.PlainText | undefined')
  reason: string | undefined;
}
