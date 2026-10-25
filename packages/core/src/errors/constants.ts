/** Maximum number of errors kept in `$causes` and in the stack's "Caused by" sections. */
export const MAX_CAUSE_DEPTH = 10;

/** Maximum depth to walk the native `cause` chain, so that the root cause can still be found. */
export const MAX_CAUSE_SCAN = 100;
