import { Config } from '../config/decorators.ts';
import { Field } from '../pipeline/rules.ts';

/** The services an error answer lists by default (`ERRORS_SERVICES_MAX`). */
export const DEFAULT_SERVICES_MAX = 20;

/** The settings of errors, read from `ERRORS_*`. */
@Config('leyyo.core.ErrorsConfig', { prefix: 'ERRORS' })
export class ErrorsConfig {
  /**
   * `ERRORS_SHOULD_FETCH_ON_START`: with a hub attached, take the errors the central application
   * watches when the pod starts (`errors.watched`), so a new pod tells of them too.
   */
  @Field('boolean') shouldFetchOnStart = true;

  /**
   * `ERRORS_SERVICES_MAX`: how many services an error answer lists in `services`, the last ones
   * (this service is the last). `1` shows only this service, `0` leaves the list out: an open API
   * does not show what is behind it.
   */
  @Field('integer') servicesMax = DEFAULT_SERVICES_MAX;
}
