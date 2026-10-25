import { isLevelOn, type LogLevel } from './level.ts';
import type { LogFormat, LogRecord } from './record.ts';

/** A line on its way to the providers: the record, and its JSON and text forms, each built once. */
export interface LogLine {
  readonly record: LogRecord;
  /** The record in the shape of the active schema. */
  json(): Readonly<Record<string, unknown>>;
  /** The record as the default readable line. */
  text(): string;
}

/** Options every provider takes, beside the options of its own library. */
export interface LogProviderOptions {
  /** Name of the provider, unique in the process; each provider class has its own default. */
  readonly name?: string;
  /** Lowest level this provider writes, e.g. `warn` for an alerting provider; every level by default. */
  readonly level?: LogLevel;
  /** Writes only the lines it accepts, e.g. `(record) => record.tags?.includes('audit') === true`. */
  readonly filter?: (record: LogRecord) => boolean;
  /** Builds the text lines of this provider, e.g. in an access log format; the default line otherwise. */
  readonly textFormatter?: (line: LogLine) => string;
}

/**
 * Where log lines go: the console, stdout, pino, a log database... A provider says which formats
 * and schemas it can write; the logger builds and masks every line once, and the provider only
 * writes it. Register one with `defineLogProvider(new XProvider({ ...leyyo }, { ...library }))`.
 */
export abstract class LogProvider<N = unknown> {
  readonly name: string;
  readonly level: LogLevel | undefined;
  readonly textFormatter: ((line: LogLine) => string) | undefined;
  readonly filter: ((record: LogRecord) => boolean) | undefined;
  /** Formats the provider can write. */
  abstract readonly formats: readonly LogFormat[];
  /** Schemas the provider can write JSON in; empty means every schema. */
  readonly schemas: readonly string[] = [];
  /** The object of the library underneath (a console, a pino logger...), for direct use. */
  abstract readonly native: N;

  /** Takes the provider class's default name and the options every provider shares. */
  constructor(defaultName: string, options: LogProviderOptions = {}) {
    this.name = options.name ?? defaultName;
    this.level = options.level;
    this.textFormatter = options.textFormatter;
    this.filter = options.filter;
  }

  /** Whether the provider can write the format (and, for JSON, the schema). */
  supports(format: LogFormat, schema: string): boolean {
    if (!this.formats.includes(format)) {
      return false;
    }
    return format === 'text' || this.schemas.length === 0 || this.schemas.includes(schema);
  }

  /**
   * Whether the provider takes the line: its level and its filter.
   * @internal
   */
  takes(record: LogRecord): boolean {
    if (this.level !== undefined && !isLevelOn(record.level, this.level)) {
      return false;
    }
    try {
      return this.filter?.(record) ?? true;
    } catch {
      return false;
    }
  }

  /**
   * Writes a line the provider takes.
   * @internal
   */
  accept(line: LogLine, format: LogFormat): void {
    if (this.takes(line.record)) {
      this.write(line, format);
    }
  }

  /**
   * The line as JSON text. When the schema left something JSON cannot hold, the line is not lost:
   * its basic fields are written instead.
   */
  protected json(line: LogLine): string {
    try {
      return JSON.stringify(line.json());
    } catch {
      const { level, time, logger, message } = line.record;
      return JSON.stringify({
        level,
        time: time.toISOString(),
        logger,
        message,
        problems: ['[Unserializable log line]'],
      });
    }
  }

  /** A text line: the provider's `textFormatter`, or the default line. */
  protected text(line: LogLine): string {
    return this.textFormatter?.(line) ?? line.text();
  }

  /** Waits until every line handed over so far is written; asynchronous providers override it. */
  flush(): Promise<void> {
    return Promise.resolve();
  }

  /** Writes one line in the format; the logger has already checked that the provider supports it. */
  protected abstract write(line: LogLine, format: LogFormat): void;
}

/** What `ConsoleProvider` writes to: the global console or one of the same shape. */
export type ConsoleLike = Pick<Console, 'debug' | 'info' | 'warn' | 'error'>;

/** Options of `ConsoleProvider`. */
export interface ConsoleProviderOptions extends LogProviderOptions {
  /** The console to write to; the global one by default. */
  readonly console?: ConsoleLike;
}

/**
 * Writes lines to the console (browsers included), JSON or text; the default provider of
 * `@leyyo/core` until another one is defined.
 */
export class ConsoleProvider extends LogProvider<ConsoleLike> {
  readonly formats: readonly LogFormat[] = ['json', 'text'];
  readonly native: ConsoleLike;

  /** Writes to the given console, or to the global one. */
  constructor(options: ConsoleProviderOptions = {}) {
    super('console', options);
    this.native = options.console ?? globalThis.console;
  }

  protected write(line: LogLine, format: LogFormat): void {
    const level = line.record.level;
    const method =
      level === 'error' || level === 'fatal'
        ? this.native.error
        : level === 'warn'
          ? this.native.warn
          : level === 'info'
            ? this.native.info
            : this.native.debug;
    const text = format === 'json' ? this.json(line) : this.text(line);
    method.call(this.native, text);
  }
}
