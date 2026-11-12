import { Field } from '../pipeline/rules.ts';
import { defineValidator } from '../pipeline/rules.ts';
import { defineLiteral } from '../types/type-registry.ts';
import { Config } from './decorators.ts';

/** Deployment environments; the values of `NODE_ENV` and `DEPLOY_ENV`. */
export const EnvironmentItems = ['production', 'development', 'staging', 'test'] as const;
/** One of `EnvironmentItems`. */
export type Environment = (typeof EnvironmentItems)[number];
defineLiteral([...EnvironmentItems], 'leyyo.core.Environment');

const TimeZone = defineValidator({
  fqn: 'leyyo.core.TimeZone',
  message: 'Must be an IANA time zone',
  check: (value) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: String(value) });
      return undefined;
    } catch {
      return {};
    }
  },
});

const GitCommit = defineValidator({
  fqn: 'leyyo.core.GitCommit',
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
  @Field('leyyo.core.Environment') nodeEnv: Environment = 'development';
  @Field('leyyo.core.Environment') deployEnv: Environment = 'development';
  @Field('text | undefined') region: string | undefined;
  @Field('text') @TimeZone() tz = 'UTC';
  @Field('boolean') isLocal = false;
  @Field('text | undefined') @GitCommit() gitCommit: string | undefined;
  /** ISO 8601 with a time zone. */
  @Field('date | undefined') buildTime: Date | undefined;
  /**
   * The readable name of the application (`Foobar service`): the description of its API document
   * and what a panel shows; the package.json `description` stands in when it is not set.
   */
  @Field('text | undefined') title: string | undefined;
  /** The Kubernetes node of the pod (`spec.nodeName` through the Downward API). */
  @Field('text | undefined') nodeName: string | undefined;
  /** The namespace of the pod (`metadata.namespace` through the Downward API). */
  @Field('text | undefined') podNamespace: string | undefined;
  /** The address of the pod (`status.podIP` through the Downward API). */
  @Field('text | undefined') podIp: string | undefined;
}
