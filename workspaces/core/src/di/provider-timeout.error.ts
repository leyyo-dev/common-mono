import { ErrorDef } from '../errors/error-def.ts';
import { ProviderError } from './provider.error.ts';

/** An async provider did not settle within its time limit (`InitOptions.factoryTimeoutMs`). */
@ErrorDef({
  message: 'Provider {{provider}} did not finish within {{timeoutMs}} ms',
  fqn: 'leyyo.core.ProviderTimeoutError',
})
export class ProviderTimeoutError extends ProviderError {}
