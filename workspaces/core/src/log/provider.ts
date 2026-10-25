import { Provider } from '../provider/pool.ts';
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
export interface LogWriterProviderOptions {
  /** Name of the provider, unique among the log writers; the technology by default. */
  readonly name?: string;
  /** Builds the text lines of this provider, e.g. in an access log format; the default line otherwise. */
  readonly textFormatter?: (line: LogLine) => string;
}

/**
 * Where log lines go: the console, stdout, pino, a log database... A provider says which formats
 * and schemas it can write; the logger builds and masks every line once, and the provider only
 * writes it. Register one with `provider.define(new XWriterProvider({ ...leyyo }, { ...library }))`.
 */
export abstract class LogWriterProvider<N = unknown> extends Provider<N> {
  readonly area = 'log-writer';
  readonly textFormatter: ((line: LogLine) => string) | undefined;
  /** Formats the provider can write. */
  abstract readonly formats: readonly LogFormat[];
  /** Schema technologies (`leyyo`, `ecs`...) the writer can write JSON in; empty means every schema. */
  readonly schemas: readonly string[] = [];

  /** Takes the technology (`console`, `pino`...) and the options every log writer shares. */
  constructor(tech: string, options: LogWriterProviderOptions = {}) {
    super(tech, options.name);
    this.textFormatter = options.textFormatter;
  }

  /** Whether the writer can write the format (and, for JSON, the schema's technology). */
  supports(format: LogFormat, schema: string): boolean {
    if (!this.formats.includes(format)) {
      return false;
    }
    return format === 'text' || this.schemas.length === 0 || this.schemas.includes(schema);
  }

  /**
   * Writes a line in the format.
   * @internal
   */
  accept(line: LogLine, format: LogFormat): void {
    this.write(line, format);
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

/** What `ConsoleWriterProvider` writes to: the global console or one of the same shape. */
export type ConsoleLike = Pick<Console, 'debug' | 'info' | 'warn' | 'error'>;

/** Options of `ConsoleWriterProvider`. */
export interface ConsoleWriterProviderOptions extends LogWriterProviderOptions {
  /** The console to write to; the global one by default. */
  readonly console?: ConsoleLike;
}

/**
 * Writes lines to the console (browsers included), JSON or text; the default provider of
 * `@leyyo/core` until another one is defined.
 */
export class ConsoleWriterProvider extends LogWriterProvider<ConsoleLike> {
  readonly formats: readonly LogFormat[] = ['json', 'text'];
  readonly native: ConsoleLike;

  /** Writes to the given console, or to the global one. */
  constructor(options: ConsoleWriterProviderOptions = {}) {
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
