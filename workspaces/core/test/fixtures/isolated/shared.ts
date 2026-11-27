import { Config, ConfigKey, defineAslRules, Field, Fqn, Secret } from '@leyyo/core';

/** A propagated field of the tests, carried into a worker like the tenant of a service. */
export const isolatedCtx = defineAslRules<{ tenantId: string }>('isolated-test.Ctx', {
  tenantId: { type: 'leyyo.core.PlainText', propagate: true },
});

/** The config of the report, read in the worker from what the main thread hands over. */
@Config('isolated-test.ReportConfig', { prefix: 'IW_REPORT', path: 'isolated.report' })
export class ReportConfig {
  @Field('leyyo.core.PlainText') @ConfigKey() title = 'Untitled';
  @Field('leyyo.core.PlainText') @Secret() apiKey!: string;
}

/** An argument DTO. */
@Fqn('isolated-test.Period')
export class Period {
  @Field('string') month!: string;
}

/** A result DTO. */
@Fqn('isolated-test.Summary')
export class Summary {
  @Field('string') month!: string;
  @Field('boolean') isPeriod!: boolean;
  @Field('boolean') isWorker!: boolean;
  @Field('string') kind!: string;
  @Field('string') correlationId!: string;
  @Field('string') tenantId!: string;
  @Field('List<string>') permissions!: string[];
  @Field('string') title!: string;
  @Field('boolean') hasSecret!: boolean;
  @Field('boolean') isSecretInEnv!: boolean;
}
