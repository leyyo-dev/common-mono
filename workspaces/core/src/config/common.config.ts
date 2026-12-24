import { Field } from '../pipeline/rules.ts';
import { definePipe, defineValidator } from '../pipeline/rules.ts';
import { Alias, Config } from './decorators.ts';
import type { Environment } from './environment.ts';

/**
 * An IANA time zone name that `Intl` knows (`Europe/Istanbul`).
 * @see IANA Time Zone Database
 */
const TimeZone = defineValidator({
  fqn: 'leyyo.core.TimeZone',
  primitive: 'string',
  message: 'Must be an IANA time zone',
  check: (value) => {
    // The default needs no `Intl`: its first `DateTimeFormat` loads the zone data, about 10 ms of
    // every start (server-533).
    if (value === 'UTC') {
      return undefined;
    }
    try {
      new Intl.DateTimeFormat('en', { timeZone: String(value) });
      return undefined;
    } catch {
      return {};
    }
  },
});

/**
 * The POSIX form of `TZ` that names no zone itself, `:<characters>` (AWS Lambda sets `:UTC`, its
 * emulator `:/etc/localtime`): the zone without the colon when `Intl` knows it, else the zone the
 * process resolved from `TZ` (Node reads it the same way).
 * @see POSIX (IEEE 1003.1) 8.3
 */
const ToTimeZone = definePipe({
  fqn: 'leyyo.core.ToTimeZone',
  mode: 'beforeValidate',
  transform: (value) => {
    if (typeof value !== 'string' || !value.startsWith(':')) {
      return value;
    }
    const name = value.slice(1);
    try {
      return new Intl.DateTimeFormat('en', { timeZone: name }).resolvedOptions().timeZone;
    } catch {
      return new Intl.DateTimeFormat('en').resolvedOptions().timeZone;
    }
  },
});

const GitCommit = defineValidator({
  fqn: 'leyyo.core.GitCommit',
  primitive: 'string',
  message: 'Must be a git commit hash (7-40 hex characters)',
  check: (value) => (typeof value === 'string' && /^[0-9a-f]{7,40}$/i.test(value) ? undefined : {}),
});

/**
 * Values the platform, DevOps or the CI set, under their usual names (no prefix): `NODE_ENV`,
 * `DEPLOY_ENV`, `REGION`, `TZ`, `IS_LOCAL`, `GIT_COMMIT`, `BUILD_TIME`, `TITLE`, and on Kubernetes, from
 * the Downward API, `NODE_NAME`, `POD_NAMESPACE`, `POD_IP`.
 */
@Config('leyyo.core.CommonConfig', { prefix: '' })
export class CommonConfig {
  /**
   * `NODE_ENV`; when it is not set, `DEPLOY_ENV`; `development` when neither is, which only a
   * process outside Kubernetes may leave so (`kubernetesServiceHost`).
   */
  @Field('leyyo.core.Environment')
  @Alias('DEPLOY_ENV')
  nodeEnv: Environment = 'development';
  /**
   * `DEPLOY_ENV`; when it is not set, `NODE_ENV`; `development` when neither is. In a Kubernetes
   * pod neither is a developer error at start, `leyyo.core.environment.unset`: a pod states its
   * environment, since `development` there would make the entity schema at start and loosen
   * checks. Only for labels (logs, metrics, traces) and the file of the environment: a decision
   * (a check that loosens, a gate, the seeds or the schema to apply) reads
   * `deployment.environment`, which is `production` until the environment is stated.
   */
  @Field('leyyo.core.Environment')
  @Alias('NODE_ENV')
  deployEnv: Environment = 'development';
  @Field('leyyo.core.PlainText | undefined')
  region: string | undefined;
  @Field('leyyo.core.PlainText')
  @ToTimeZone()
  @TimeZone()
  tz = 'UTC';
  @Field('boolean')
  isLocal = false;
  /**
   * `DI_RECORDS_MISSING_REASON`: why the application runs without `types.json` of `leyyo gen`
   * outside `development` and `test` (nvl-1014). Without it such a start fails
   * (`leyyo.core.di.records.missing`); with it the start goes on and logs the reason once.
   */
  @Field('leyyo.core.PlainText | undefined')
  diRecordsMissingReason: string | undefined;
  @Field('leyyo.core.PlainText | undefined')
  @GitCommit()
  gitCommit: string | undefined;
  /**
   * ISO 8601 with a time zone.
   * @see ISO 8601
   */
  @Field('date | undefined')
  buildTime: Date | undefined;
  /**
   * The readable name of the application (`Foobar service`): the description of its API document
   * and what a panel shows; the package.json `description` stands in when it is not set.
   */
  @Field('leyyo.core.PlainText | undefined')
  title: string | undefined;
  /** The Kubernetes node of the pod (`spec.nodeName` through the Downward API). */
  @Field('leyyo.core.PlainText | undefined')
  nodeName: string | undefined;
  /** The namespace of the pod (`metadata.namespace` through the Downward API). */
  @Field('leyyo.core.PlainText | undefined')
  podNamespace: string | undefined;
  /** The address of the pod (`status.podIP` through the Downward API). */
  @Field('leyyo.core.PlainText | undefined')
  podIp: string | undefined;
  /**
   * `KUBERNETES_SERVICE_HOST`, which Kubernetes sets in every pod: whether the process runs in a
   * pod, where `DEPLOY_ENV` (or `NODE_ENV`) must be set (`leyyo.core.environment.unset`).
   */
  @Field('leyyo.core.PlainText | undefined')
  kubernetesServiceHost: string | undefined;
}
