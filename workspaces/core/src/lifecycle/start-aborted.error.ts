import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';
import { FQN } from '../leyyo/namespace.ts';

/** The start of the application, or its task, was stopped before it ended (`lifecycle.stop()`). */
@ErrorDef(FQN, { message: 'The start was stopped at the stage {{stage}}' })
export class StartAbortedError extends BaseError {}
