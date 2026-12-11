import {
  Config,
  ConfigKey,
  defineAslRules,
  Field,
  Fqn,
  generic,
  Secret,
  ServerSet,
} from '@leyyo/core';

/** A propagated field of the tests, carried into a worker like the tenant of a service. */
export const isolatedCtx = defineAslRules<{ tenantId: string; userId: string }>(
  'isolated-test.Ctx',
  {
    tenantId: { type: 'leyyo.core.PlainText', propagate: true, maxLength: 64 },
    // Not propagated, like the caller's ids of @leyyo/caller: it crosses as its value.
    userId: { type: 'leyyo.core.PlainText', pii: true },
  },
);

/** The config of the report, read in the worker from what the main thread hands over. */
@Config('isolated-test.ReportConfig', { prefix: 'IW_REPORT', path: 'isolated.report' })
export class ReportConfig {
  @Field('leyyo.core.PlainText')
  @ConfigKey()
  title = 'Untitled';
  @Field('leyyo.core.PlainText')
  @Secret()
  apiKey!: string;
}

/** An argument DTO. */
@Fqn('isolated-test.Period')
export class Period {
  @Field('string')
  month!: string;
}

/** A result DTO. */
@Fqn('isolated-test.Summary')
export class Summary {
  @Field('string')
  month!: string;
  @Field('boolean')
  isPeriod!: boolean;
  @Field('boolean')
  isWorker!: boolean;
  @Field('string')
  kind!: string;
  @Field('string')
  correlationId!: string;
  @Field('string')
  tenantId!: string;
  @Field('List<string>')
  permissions!: string[];
  @Field('string')
  title!: string;
  @Field('boolean')
  hasSecret!: boolean;
  @Field('boolean')
  isSecretInEnv!: boolean;
}

/** A DTO with fields the server sets, as a stored record has them. */
@Fqn('isolated-test.Stamp')
export class Stamp {
  @Field('string')
  @ServerSet()
  id!: string;
  @Field('string')
  @ServerSet()
  createdAt!: string;
  @Field('string')
  note!: string;
}

/** A DTO with server-set fields of its own and in the DTOs inside it. */
@Fqn('isolated-test.Ledger')
export class Ledger {
  @Field('string')
  @ServerSet()
  id!: string;
  @Field(Stamp)
  head!: Stamp;
  @Field(generic('List', Stamp))
  stamps!: Stamp[];
}
