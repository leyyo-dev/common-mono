/** Maximum number of errors kept in `$causes` and in the stack's "Caused by" sections. */
export const MAX_CAUSE_DEPTH = 10;

/**
 * Maximum number of items of a `MultipleError` whose stacks are joined into its own as
 * "Suppressed" sections; the rest is counted. A ValidationError of a hostile body holds many
 * items, and joining every stack built strings of hundreds of megabytes.
 */
export const MAX_SUPPRESSED = 5;

/** Maximum depth to walk the native `cause` chain, so that the root cause can still be found. */
export const MAX_CAUSE_SCAN = 100;
