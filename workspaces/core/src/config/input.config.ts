import { Config } from './decorators.ts';
import { Field } from '../pipeline/rules.ts';
import type { ExtraMode } from '../pipeline/extra-mode.ts';

/**
 * Input settings of the application from the environment: `INPUT_EXTRA` (what a DTO does with
 * fields it does not declare, unless it says so itself: `strip`, `allow`, `reject`), and the limits
 * of `parseInput` (`INPUT_MAX_ITEMS` per array, list, set, map or record, `INPUT_MAX_KEYS` per
 * input object of a DTO, `INPUT_MAX_DEPTH` levels, `INPUT_MAX_ISSUES` problems collected before the
 * walk stops), so a huge body cannot tie up a service.
 */
@Config('leyyo.core.InputConfig', { prefix: 'INPUT' })
export class InputConfig {
  @Field('leyyo.core.ExtraMode')
  extra: ExtraMode = 'strip';
  @Field('leyyo.core.Integer')
  maxItems = 10_000;
  @Field('leyyo.core.Integer')
  maxKeys = 1_000;
  @Field('leyyo.core.Integer')
  maxDepth = 64;
  @Field('leyyo.core.Integer')
  maxIssues = 100;
}
