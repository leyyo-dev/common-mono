import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';
import { FQN } from '../leyyo/namespace.ts';

/**
 * The worker of an isolated call ended without an answer: it failed to start (a module that does
 * not load), crashed, ran out of memory or exited.
 */
@ErrorDef(FQN, {
  message: 'The worker of isolated call {{target}}.{{method}} ended without an answer',
})
export class IsolatedWorkerError extends BaseError {}
