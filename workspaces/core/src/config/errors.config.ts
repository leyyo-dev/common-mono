import { Config } from './decorators.ts';
import { Field } from '../pipeline/rules.ts';

/** The services an error answer lists by default (`ERRORS_SERVICES_MAX`). */
export const DEFAULT_SERVICES_MAX = 20;

/** The settings of errors, read from `ERRORS_*`. */
@Config('leyyo.core.ErrorsConfig', { prefix: 'ERRORS' })
export class ErrorsConfig {
  /**
   * `ERRORS_SERVICES_MAX`: how many services an error answer lists in `services`, the last ones
   * (this service is the last). `1` shows only this service, `0` leaves the list out. Only a
   * caller inside the platform gets it (`propagation.isFromPlatform`); an outside caller never
   * does, whatever the number.
   */
  @Field('leyyo.core.Integer')
  servicesMax = DEFAULT_SERVICES_MAX;
}
