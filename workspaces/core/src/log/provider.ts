import { Provider } from '../provider/provider.ts';
import { ProviderSetup } from '../provider/setup.ts';
import type { LogFormat } from './log-format.ts';
import type { LogRecord } from './record.ts';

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
 * The members of `LogWriterProvider` only leyyo packages use: its `$leyyo` view.
 * @internal
 */
export interface LogWriterLeyyo {
  /** Writes a line in the format. */
  accept(line: LogLine, format: LogFormat): void;
}

/**
 * Where log lines go: stdout, pino, a log database... Without one, the logger writes to the
 * console itself. A provider says which formats
 * and schemas it can write; the logger builds and masks every line once, and the provider only
 * writes it: `PinoWriterProvider.create().pino({ ... }).writer({ ... }).attach()`.
 */
export abstract class LogWriterProvider<N = unknown> extends Provider<N> {
  private _view: LogWriterLeyyo | undefined;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): LogWriterLeyyo {
    this._view ??= {
      accept: (line, format) => {
        this._accept(line, format);
      },
    };
    return this._view;
  }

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
  private _accept(line: LogLine, format: LogFormat): void {
    this.write(line, format);
  }

  /**
   * The line as JSON text. When the schema left something JSON cannot hold, the line is not lost:
   * its basic fields are written instead.
   */
  protected json(line: LogLine): string {
    return lineToJson(line);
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

/**
 * The line as JSON text. When the schema left something JSON cannot hold, the line is not lost:
 * its basic fields are written instead.
 * @internal
 */
export function lineToJson(line: LogLine): string {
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
