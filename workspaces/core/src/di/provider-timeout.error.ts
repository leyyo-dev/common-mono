import { ErrorDef } from '../errors/error-def.ts';
import { ProviderError } from './provider.error.ts';
import { FQN } from '../leyyo/namespace.ts';

/** An async provider did not settle within its time limit (`InitOptions.factoryTimeoutMs`). */
@ErrorDef(FQN, {
  message: 'Provider {{provider}} did not finish within {{timeoutMs}} ms',
})
export class ProviderTimeoutError extends ProviderError {}
