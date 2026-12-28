import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';
import { FQN } from '../leyyo/namespace.ts';

/**
 * The reader of a stream stopped before its end (a client that went away, a `break`), so the
 * call ran `fail` instead of `complete` of its call-scoped instances. It has no status: it is never
 * answered, the reader is gone.
 */
@ErrorDef(FQN, {
  message: 'The reader stopped the stream before its end',
})
export class StreamStoppedError extends BaseError {}
