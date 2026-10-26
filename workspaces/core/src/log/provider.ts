import { Provider, ProviderSetup, type ProviderFactory } from '../provider/pool.ts';
import type { LogFormat, LogRecord } from './record.ts';

/** A line on its way to the providers: the record, and its JSON and text forms, each built once. */
export interface LogLine {
  readonly record: LogRecord;
  /** The record in the shape of the active schema. */
  json(): Readonly<Record<string, unknown>>;
  /** The record as the default readable line. */
  text(): string;
}

/** Leyyo options of every log writer (`.writer(...)`), beside the options of its own library. */
export interface LogWriterOptions {
  /** Builds the text lines of this provider, e.g. in an access log format; the default line otherwise. */
  readonly textFormatter?: (line: LogLine) => string;
}

/** Options a log writer setup collects, by setup method. */
export interface LogWriterSetupOptions {
  readonly writer?: LogWriterOptions;
}

/** The setup of a log writer: `.writer(...)`, the technology's own method, `.attach()`. */
export class LogWriterSetup<
  P extends LogWriterProvider,
  O extends LogWriterSetupOptions = LogWriterSetupOptions,
> extends ProviderSetup<P, O> {
  /** The options every log writer takes. */
  writer(options: LogWriterOptions): this {
    return this.set('writer', options);
  }
}

/**
 * Where log lines go: the console, stdout, pino, a log database... A provider says which formats
 * and schemas it can write; the logger builds and masks every line once, and the provider only
 * writes it: `PinoWriterProvider.create().pino({ ... }).writer({ ... }).attach()`.
 */
export abstract class LogWriterProvider<N = unknown> extends Provider<N> {
  readonly area = 'log-writer';
  readonly textFormatter: ((line: LogLine) => string) | undefined;
  /** Formats the provider can write. */
  abstract readonly formats: readonly LogFormat[];
  /** Schema technologies (`leyyo`, `ecs`...) the writer can write JSON in; empty means every schema. */
  readonly schemas: readonly string[] = [];

  /** Takes the technology (`console`, `pino`...), the name and the options every log writer shares. */
  protected constructor(tech: string, name: string | undefined, options: LogWriterOptions = {}) {
    super(tech, name);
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

/** Options of `.console(...)`. */
export interface ConsoleOptions {
  /** The console to write to; the global one by default. */
  readonly console?: ConsoleLike;
}

/** Options a console writer setup collects. */
export interface ConsoleWriterSetupOptions extends LogWriterSetupOptions {
  readonly console?: ConsoleOptions;
}

/** The setup of `ConsoleWriterProvider`. */
export class ConsoleWriterSetup extends LogWriterSetup<
  ConsoleWriterProvider,
  ConsoleWriterSetupOptions
> {
  /** The console's own options. */
  console(options: ConsoleOptions): this {
    return this.set('console', options);
  }
}

/**
 * Writes lines to the console (browsers included), JSON or text; the default provider of
 * `@leyyo/core` until another one is defined.
 */
export class ConsoleWriterProvider extends LogWriterProvider<ConsoleLike> {
  readonly formats: readonly LogFormat[] = ['json', 'text'];
  readonly native: ConsoleLike;

  /** The setup of a console writer: `.console(...)`, `.writer(...)`, `.attach()`. */
  static create(name?: string): ConsoleWriterSetup {
    const factory: ProviderFactory<ConsoleWriterProvider, ConsoleWriterSetupOptions> = (o, n) =>
      new ConsoleWriterProvider(n, o);
    return new ConsoleWriterSetup(name, factory);
  }

  /** Writes to the given console, or to the global one. */
  protected constructor(name: string | undefined, options: Readonly<ConsoleWriterSetupOptions>) {
    super('console', name, options.writer);
    this.native = options.console?.console ?? globalThis.console;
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
