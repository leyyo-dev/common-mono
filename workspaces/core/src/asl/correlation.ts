import { Config } from '../config/decorators.ts';
import { config } from '../config/engine.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { Field, defineValidator } from '../pipeline/rules.ts';
import { asl } from './asl.ts';

/**
 * An HTTP header name (RFC 9110 token).
 * @see RFC 9110
 */
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
/** What a correlation id read from outside may hold; anything else gets a new id. */
const CORRELATION_ID = /^[\w.:-]{1,128}$/;
const DEFAULT_HEADER = 'Correlation-Id';
/** The header of events (`ctx.4.2`): fixed, lower case, never renamed or turned off. */
const EVENT_HEADER = 'correlation-id';

const HeaderName = defineValidator({
  fqn: 'leyyo.core.HeaderName',
  message: 'Must be an HTTP header name',
  check: (value) => (typeof value === 'string' && HEADER_NAME.test(value) ? undefined : {}),
});

/**
 * Where the correlation id travels: `CORRELATION_HEADER` (`Correlation-Id` by default);
 * `CORRELATION=off` turns the header off, while every context still has an id for the logs.
 */
@Config('leyyo.core.CorrelationConfig', { prefix: 'CORRELATION', switchable: true })
export class CorrelationConfig {
  @Field('text') @HeaderName() header = DEFAULT_HEADER;
}

/** Settings given in code; they win over the environment. */
export interface CorrelationOptions {
  /** The header name, e.g. `X-Request-Id`. */
  readonly header?: string;
  /** `false` turns the header off. */
  readonly isEnabled?: boolean;
}

/** Headers as transports hold them; names in any case. */
export type HeaderBag = Readonly<Record<string, string | readonly string[] | undefined>>;

/**
 * Reads and writes the correlation id in headers, so every transport (servers, HTTP clients,
 * brokers, pub/sub) uses the same name and the same check. Services never write the header name.
 */
export interface Correlation {
  /** The header name, or `undefined` when the header is turned off. */
  readonly header: string | undefined;
  /** The header of events (messages of brokers and pub/sub): always `correlation-id`. */
  readonly eventHeader: string;
  /**
   * Settings in code, over the environment.
   * @throws {DeveloperError} `leyyo.core.correlation.invalid-header` for a name that is not a header name.
   */
  configure(options: CorrelationOptions): void;
  /** The id in incoming headers (any case), when the header is on and the value is well-formed. */
  fromHeaders(headers: HeaderBag): string | undefined;
  /** Writes the id of the active context into outgoing headers, when the header is on. */
  toHeaders(headers: Record<string, string>): void;
  /** The id in the headers of an incoming event (any case), when it is well-formed. */
  fromEvent(headers: HeaderBag): string | undefined;
  /** Writes the id of the active context into the headers of an outgoing event. */
  toEvent(headers: Record<string, string>): void;
  /** Drops the settings given in code. Only for tests. */
  $testReset(): void;
}

class CorrelationImpl implements Correlation {
  private _options: CorrelationOptions = {};

  get eventHeader(): string {
    return EVENT_HEADER;
  }

  get header(): string | undefined {
    if (this._options.isEnabled === false) {
      return undefined;
    }
    if (this._options.header !== undefined) {
      return this._options.header;
    }
    if (!config.isLoaded) {
      return DEFAULT_HEADER;
    }
    return config.isEnabled(CorrelationConfig) ? config.get(CorrelationConfig).header : undefined;
  }

  configure(options: CorrelationOptions): void {
    if (options.header !== undefined && !HEADER_NAME.test(options.header)) {
      throw new DeveloperError(
        'leyyo.core.correlation.invalid-header',
        `Not an HTTP header name: ${options.header}`,
        {
          header: options.header,
          hint: 'The correlation id travels in an HTTP header, so its name must be a valid header name (RFC 9110 token).',
          fix: "Give a header name without spaces or separators, e.g. correlation.configure({ header: 'Request-Id' }), or { isEnabled: false } to turn it off.",
        },
      );
    }
    this._options = { ...this._options, ...options };
  }

  fromHeaders(headers: HeaderBag): string | undefined {
    const name = this.header?.toLowerCase();
    return name === undefined ? undefined : this._read(headers, name);
  }

  toHeaders(headers: Record<string, string>): void {
    const name = this.header;
    const id = asl.correlationId;
    if (name !== undefined && id !== undefined) {
      // One header: a spelling of another case (`request-id` for `Request-Id`) is replaced.
      const lower = name.toLowerCase();
      for (const key of Object.keys(headers)) {
        if (key !== name && key.toLowerCase() === lower) {
          Reflect.deleteProperty(headers, key);
        }
      }
      headers[name] = id;
    }
  }

  fromEvent(headers: HeaderBag): string | undefined {
    return this._read(headers, EVENT_HEADER);
  }

  toEvent(headers: Record<string, string>): void {
    const id = asl.correlationId;
    if (id !== undefined) {
      headers[EVENT_HEADER] = id;
    }
  }

  $testReset(): void {
    this._options = {};
  }

  /** The well-formed id under a lower-case name, in headers of any case. */
  private _read(headers: HeaderBag, name: string): string | undefined {
    for (const [key, raw] of Object.entries(headers)) {
      if (key.toLowerCase() !== name) {
        continue;
      }
      const value = typeof raw === 'string' ? raw : raw?.[0];
      return value !== undefined && CORRELATION_ID.test(value) ? value : undefined;
    }
    return undefined;
  }
}

/** The correlation header of the process: `correlation.fromHeaders(req.headers)`. */
export const correlation: Correlation = new CorrelationImpl();
