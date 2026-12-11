import { Field } from '../pipeline/rules.ts';
import { Config } from './decorators.ts';

/** The W3C limit of a whole `baggage` header, in bytes. */
const HEADER_MAX_BYTES = 8192;

/**
 * How the context fields marked `propagate` travel in the W3C `baggage` header (`propagation`).
 *
 * `PROPAGATION_TRUSTED_KINDS`: the call kinds (`asl.kind`) whose callers are all inside the
 * platform (the network is trusted), separated by `;` (`event;grpc`): the baggage of every call of
 * such a kind is taken, with or without a token. None by default. Without it, the baggage of a
 * call is taken only when the call proves to come from a service: it carries a machine token, the
 * one `@RequireM2m` of `@leyyo/security` accepts (`propagation.trustCaller`); a user's token or
 * none is outside, whatever the network. An inbound transport may trust its network for itself
 * (`isBaggageTrusted` of its setup or its config), which wins over this list for its calls.
 *
 * `PROPAGATION_MAX_BYTES`: the budget of the propagated fields of the process in the header, 4096
 * by default, at most 8192 (the W3C limit; the header also carries OpenTelemetry's entries and
 * those of the services before). The start sums the worst case of every propagated field of every
 * rule set (`baggageBudget`) and refuses a sum past it.
 * @see W3C Baggage
 */
@Config('leyyo.core.PropagationConfig', {
  prefix: 'PROPAGATION',
  validate: (values) => {
    const max = values['maxBytes'];
    return (
      max === undefined ||
      (typeof max === 'number' && Number.isSafeInteger(max) && max > 0 && max <= HEADER_MAX_BYTES)
    );
  },
})
export class PropagationConfig {
  @Field('List<leyyo.core.PlainText>')
  trustedKinds: string[] = [];
  @Field('leyyo.core.Integer')
  maxBytes = 4096;
}
