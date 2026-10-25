import { Config, Ota } from '../config/decorators.ts';
import { Field } from '../pipeline/rules.ts';
import type { LogLevel } from './level.ts';

/**
 * Log levels: `LOG_LEVEL` for every logger, `LOG_LEVELS` per logger name or FQN prefix
 * (`leyyo.core.*=warn;com.acme.orders.*=debug;OrderService=trace`; the longest match wins).
 * Both can change at run time through OTA, without a restart.
 */
@Config('leyyo.core.LogConfig', { prefix: 'LOG' })
export class LogConfig {
  @Field('leyyo.core.LogLevel') @Ota() level: LogLevel = 'info';
  @Field('Record<text, leyyo.core.LogLevel>') @Ota() levels: Record<string, LogLevel> = {};
}
