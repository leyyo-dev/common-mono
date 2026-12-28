import { ErrorDef } from '../errors/error-def.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import { FQN } from '../leyyo/namespace.ts';

/**
 * A start found several mistakes at once (common-1721): the `ConfigLoadError` of the config and
 * the problems the checks of the classes found in the same start (decorator constraints, unions
 * of DTOs, rules of type records, a catalog entry no unit lists), one item each, so one start
 * names them all instead of one per fix.
 */
@ErrorDef(FQN, {
  message: 'The start found {{count}} problems',
  group: 'developer',
})
export class StartCheckError extends MultipleError {}
