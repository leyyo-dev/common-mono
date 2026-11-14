import { Config } from './decorators.ts';
import { Field } from '../pipeline/rules.ts';
import type { LogFormat } from '../log/log-format.ts';
import type { LogLevel } from '../log/log-level.ts';

/**
 * Log settings from the environment: `LOG_LEVEL` for every logger (levels per logger name come
 * from a log package, `logger.useRules`), `LOG_FORMAT` (`json` or `text`; `text` on a developer
 * machine by default), `LOG_PII_KEYS` (more keys masked everywhere) and the size limits
 * (`LOG_MAX_STRING`, `LOG_MAX_ITEMS`, `LOG_MAX_KEYS`, `LOG_MAX_DEPTH`, `LOG_MAX_LINE`). Stack
 * shortening comes from a log package (`logger.useStackShaper`). Code wins over them.
 */
@Config('leyyo.core.LogConfig', { prefix: 'LOG' })
export class LogConfig {
  @Field('leyyo.core.LogLevel') level: LogLevel = 'info';
  @Field('leyyo.core.LogFormat | undefined') format: LogFormat | undefined;
  @Field('List<text>') piiKeys: string[] = [];
  @Field('integer | undefined') maxString: number | undefined;
  @Field('integer | undefined') maxItems: number | undefined;
  @Field('integer | undefined') maxKeys: number | undefined;
  @Field('integer | undefined') maxDepth: number | undefined;
  @Field('integer | undefined') maxLine: number | undefined;
}
