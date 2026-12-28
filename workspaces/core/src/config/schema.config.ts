import { Field } from '../pipeline/rules.ts';
import { Config } from './decorators.ts';

/** Whether the schema steps run when the application starts (`SCHEMA_*`). */
@Config('leyyo.core.SchemaConfig', { prefix: 'SCHEMA', onDemand: true })
export class SchemaConfig {
  /**
   * `SCHEMA_ON_START`: runs every schema step at bootstrap (`schemaSteps`), so a developer never
   * runs `leyyo run core.schema` by hand. On by default in `development` and `test`, off in
   * `staging` and `production` (`DEPLOY_ENV`): there a deploy step makes the schema (a Job or an
   * init container running `leyyo run core.schema`), since pods would race to build it, a large
   * index would hold the start, and the application's database user should not change the schema.
   */
  @Field('boolean | undefined')
  onStart?: boolean;
}
