import {
  CorrelationConfig,
  DEFAULT_CORRELATION_HEADER,
  HEADER_NAME,
} from '../config/correlation.config.ts';
import { config } from '../config/engine.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { backgroundWork } from '../lifecycle/background-work.ts';
import { asl } from './asl.ts';
import { headerAliases } from './header-aliases.ts';

/**
 * What a correlation id read from outside may hold: 1 to 128 letters, digits and `_ . : -`
 * (a UUID, a W3C trace id, `req-42`); anything else gets a new id, said at debug (common-1750).
 */
const CORRELATION_ID = /^[\w.:-]{1,128}$/;
/** How much of a refused id the debug line keeps. */
const SHOWN_CHARS = 64;
/** The control characters of a received id, escaped in its log line. */
// eslint-disable-next-line no-control-regex -- control characters are what it finds
const CONTROL = /[\u0000-\u001f\u007f]/g;
/** The header of events (`ctx.4.2`): fixed, lower case, never renamed or turned off. */
const EVENT_HEADER = 'correlation-id';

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
  /**
   * The id in incoming headers (any case, or an alias of the header: `X-Correlation-Id`, a
   * `headerAliases.rename`), when the header is on and the value is well-formed.
   * @see RFC 6648 3
   */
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
      return DEFAULT_CORRELATION_HEADER;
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
    const name = this.header;
    if (name === undefined) {
      return undefined;
    }
    return this._checked(headerAliases.find(headers, name), name);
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
      return this._checked(typeof raw === 'string' ? raw : raw?.[0], name);
    }
    return undefined;
  }

  /**
   * `value` when it is well-formed; a value that is not is replaced by a new id, so the caller's id
   * would be in no line and no answer: it is logged at debug, cut and escaped (common-1750). The
   * logger is loaded then, as it imports this module itself.
   */
  private _checked(value: string | undefined, header: string): string | undefined {
    if (value === undefined || CORRELATION_ID.test(value)) {
      return value;
    }
    // Only control characters are escaped: the log line escapes the rest itself, so a search for
    // the id as sent finds it (vs-nestjs, 2026-12-11: quotes came out escaped twice).
    const shown = value
      .slice(0, SHOWN_CHARS)
      .replace(CONTROL, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
    // The id of the context checking it: the new one of the call, read before the logger loads.
    const given = asl.correlationId;
    backgroundWork.defer(
      import('../log/logger.ts').then(({ logger }) => {
        const log = logger.named('leyyo.core.Correlation');
        if (log.isEnabled('debug')) {
          log.debug('a malformed correlation id was replaced', {
            header,
            length: value.length,
            start: value.length > SHOWN_CHARS ? `${shown}…` : shown,
            ...(given === undefined ? {} : { correlationId: given }),
          });
        }
      }),
    );
    return undefined;
  }
}

/** The correlation header of the process: `correlation.fromHeaders(req.headers)`. */
export const correlation: Correlation = new CorrelationImpl();
