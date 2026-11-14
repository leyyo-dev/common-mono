// samet-define:literal
const ITEMS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
/** A log level; `silent` writes nothing. The values of `LOG_LEVEL`. */
export type LogLevel = (typeof ITEMS)[number];
/** Log levels, most severe first. */
export const LogLevelItems: readonly [LogLevel, ...LogLevel[]] = ITEMS;
