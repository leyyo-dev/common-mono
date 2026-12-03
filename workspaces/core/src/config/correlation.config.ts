import { Field, defineValidator } from '../pipeline/rules.ts';
import { Config } from './decorators.ts';

/**
 * An HTTP header name (RFC 9110 token); `correlation.setOptions` checks a header given in code
 * with it too.
 * @see RFC 9110
 */
export const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

/** The header the correlation id travels in when nothing else is set. */
export const DEFAULT_CORRELATION_HEADER = 'Correlation-Id';

const HeaderName = defineValidator({
  fqn: 'leyyo.core.HeaderName',
  primitive: 'string',
  message: 'Must be an HTTP header name',
  check: (value) => (typeof value === 'string' && HEADER_NAME.test(value) ? undefined : {}),
});

/**
 * Where the correlation id travels: `CORRELATION_HEADER` (`Correlation-Id` by default);
 * `CORRELATION=off` turns the header off, while every context still has an id for the logs.
 */
@Config('leyyo.core.CorrelationConfig', { prefix: 'CORRELATION', switchable: true })
export class CorrelationConfig {
  @Field('leyyo.core.PlainText')
  @HeaderName()
  header = DEFAULT_CORRELATION_HEADER;
}
