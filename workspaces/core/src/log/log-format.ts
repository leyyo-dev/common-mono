// leyyo-define:literal
const ITEMS = ['json', 'text'] as const;
/** How a line is written: `json` for machines, `text` for people. The values of `LOG_FORMAT`. */
export type LogFormat = (typeof ITEMS)[number];
/** Every log format. */
export const LogFormatItems: readonly [LogFormat, ...LogFormat[]] = ITEMS;
