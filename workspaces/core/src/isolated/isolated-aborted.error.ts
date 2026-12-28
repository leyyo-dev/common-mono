import { ErrorDef } from '../errors/error-def.ts';
import { BaseError } from '../errors/base.error.ts';
import { FQN } from '../leyyo/namespace.ts';

/** The caller aborted an isolated call (its signal); the worker was told, then terminated. */
@ErrorDef(FQN, {
  message: 'Isolated call {{target}}.{{method}} was aborted',
})
export class IsolatedAbortedError extends BaseError {}
