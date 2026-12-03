import { Field } from '../pipeline/rules.ts';
import { Config } from './decorators.ts';

/**
 * Whom the context fields of an incoming W3C `baggage` header are taken from
 * (`propagation.fromInbound`): `PROPAGATION_TRUSTED_KINDS`, the call kinds (`asl.kind`) whose
 * sources are inside the platform, separated by `;` (`event;grpc`). None by default, so a value a
 * caller claims never reaches the context unless the service says where its trusted callers come
 * from. An inbound transport may decide for itself (`isBaggageTrusted` of its setup or its config),
 * which wins over this list for its calls.
 */
@Config('leyyo.core.PropagationConfig', { prefix: 'PROPAGATION' })
export class PropagationConfig {
  @Field('List<leyyo.core.PlainText>')
  trustedKinds: string[] = [];
}
