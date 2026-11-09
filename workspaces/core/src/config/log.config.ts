import { Config } from './decorators.ts';
import { Field } from '../pipeline/rules.ts';
import type { LogLevel } from '../log/level.ts';
import type { LogFormat } from '../log/record.ts';

/**
 * Log settings from the environment: `LOG_LEVEL` for every logger, `LOG_LEVELS` per logger name
 * or FQN prefix (`com.acme.orders.*=debug;com.acme.orders.OrderService=trace`), `LOG_FORMAT`
 * (`json` or `text`; `text` on a developer machine by default), `LOG_PII_KEYS` (more keys masked
 * everywhere), the size limits (`LOG_MAX_STRING`, `LOG_MAX_ITEMS`, `LOG_MAX_KEYS`, `LOG_MAX_DEPTH`, `LOG_MAX_LINE`) and the
 * stack shortening (`LOG_SHORTCUTS="m=mercedes"`, `LOG_STACK_PREFIXES`, `LOG_STACK_COMPACT`,
 * `LOG_STACK_STRIP_DIRS`). Code wins over them; OTA (`logger.ota`) wins over code for the levels
 * and the PII keys.
 */
@Config('leyyo.core.LogConfig', { prefix: 'LOG' })
export class LogConfig {
  @Field('leyyo.core.LogLevel') level: LogLevel = 'info';
  @Field('Record<text, leyyo.core.LogLevel>') levels: Record<string, LogLevel> = {};
  @Field('leyyo.core.LogFormat | undefined') format: LogFormat | undefined;
  @Field('List<text>') piiKeys: string[] = [];
  @Field('integer | undefined') maxString: number | undefined;
  @Field('integer | undefined') maxItems: number | undefined;
  @Field('integer | undefined') maxKeys: number | undefined;
  @Field('integer | undefined') maxDepth: number | undefined;
  @Field('integer | undefined') maxLine: number | undefined;
  /** Letter → npm scope without `@`: `m=mercedes` writes `@mercedes/` as `#m/` in stacks. */
  @Field('Record<text, text>') shortcuts: Record<string, string> = {};
  @Field('List<text>') stackPrefixes: string[] = [];
  @Field('boolean') stackCompact = true;
  @Field('List<text> | undefined') stackStripDirs: string[] | undefined;
  /**
   * `LOG_SHOULD_FETCH_ON_START`: with a hub attached, take the levels set from the central
   * application when the pod starts, so a pod set to `debug` stays there after a restart.
   */
  @Field('boolean') shouldFetchOnStart = true;
}
