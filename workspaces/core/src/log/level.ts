import { defineLiteral } from '../types/type-registry.ts';

/** Log levels, most severe first; `silent` writes nothing. The values of `LOG_LEVEL`. */
export const LogLevelItems = [
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
] as const;
/** One of `LogLevelItems`. */
export type LogLevel = (typeof LogLevelItems)[number];
/** A level a line can be written at: every level but `silent`. */
export type LineLevel = Exclude<LogLevel, 'silent'>;
defineLiteral([...LogLevelItems], 'leyyo.core.LogLevel');

const RANK: Readonly<Record<LogLevel, number>> = {
  fatal: 60,
  error: 50,
  warn: 40,
  info: 30,
  debug: 20,
  trace: 10,
  silent: Number.POSITIVE_INFINITY,
};

/**
 * Whether a line of `level` is written when the threshold is `threshold`.
 * @internal
 */
export function isLevelOn(level: LineLevel, threshold: LogLevel): boolean {
  return RANK[level] >= RANK[threshold];
}
