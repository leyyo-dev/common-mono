import { Config } from './decorators.ts';
import { Field } from '../pipeline/rules.ts';

/** A host pattern: a host name or IPv4 address, or `*.` and a domain (whole labels only). */
const HOST_PATTERN =
  /^(\*\.)?[a-z0-9_]([a-z0-9_-]*[a-z0-9_])?(\.[a-z0-9_]([a-z0-9_-]*[a-z0-9_])?)*$/i;

/**
 * The trusted network of the deployment, `TRANSPORT_*`, read by `transportPolicy`: connections to
 * these hosts may leave the machine without verified TLS, because something else protects the
 * path (a service mesh doing mTLS). Empty by default, so the policy stays secure by default.
 * @see RFC 9325
 */
@Config('leyyo.core.TransportConfig', {
  prefix: 'TRANSPORT',
  // A pattern that is not a host or *.domain refuses the section at the load (TRANSPORT).
  validate: (values) =>
    ((values['trustedHosts'] as readonly string[] | undefined) ?? []).every((p) =>
      HOST_PATTERN.test(p),
    ),
})
export class TransportConfig {
  /**
   * `TRANSPORT_TRUSTED_HOSTS`: hosts whose connections count as exceptions of the transport
   * policy, separated by `;`: an exact host (`orders.internal`) or `*.` and a domain
   * (`*.svc.cluster.local`, which matches `orders.prod.svc.cluster.local` and never
   * `evilsvc.cluster.local`). Empty by default.
   */
  @Field('List<leyyo.core.PlainText>')
  trustedHosts: string[] = [];
  /**
   * `TRANSPORT_TRUSTED_REASON`: why the trusted hosts need no verified TLS (`service mesh mTLS
   * (Istio)`); required in `staging` and `production`.
   */
  @Field('leyyo.core.PlainText | undefined')
  trustedReason: string | undefined;
}
