import type { LogLevel } from './log-level.ts';

/** A level a line can be written at: every level but `silent`. */
export type LineLevel = Exclude<LogLevel, 'silent'>;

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
