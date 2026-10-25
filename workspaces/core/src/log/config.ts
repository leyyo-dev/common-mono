import { Config } from '../config/decorators.ts';
import { Field } from '../pipeline/rules.ts';
import type { LogLevel } from './level.ts';
import type { LogFormat } from './record.ts';

/**
 * Log settings from the environment: `LOG_LEVEL` for every logger, `LOG_LEVELS` per logger name
 * or FQN prefix (`com.acme.orders.*=debug;com.acme.orders.OrderService=trace`), `LOG_FORMAT`
 * (`json` or `text`; `text` on a developer machine by default) and `LOG_SCHEMA` (a defined
 * schema's name; `leyyo` by default). Code wins over them, OTA over code (`logger.ota`).
 */
@Config('leyyo.core.LogConfig', { prefix: 'LOG' })
export class LogConfig {
  @Field('leyyo.core.LogLevel') level: LogLevel = 'info';
  @Field('Record<text, leyyo.core.LogLevel>') levels: Record<string, LogLevel> = {};
  @Field('leyyo.core.LogFormat | undefined') format: LogFormat | undefined;
  @Field('text | undefined') schema: string | undefined;
}
