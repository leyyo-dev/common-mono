import type { Writable } from 'node:stream';
import {
  LogWriterProvider,
  type LogFormat,
  type LogLine,
  type LogWriterProviderOptions,
} from '@leyyo/core';

/** Options of `StdoutWriterProvider`. */
export interface StdoutWriterProviderOptions extends LogWriterProviderOptions {
  /** Where lines go; `process.stdout` by default. */
  readonly stream?: Writable;
  /**
   * Lines wait in a buffer and are written together on the next turn of the event loop (or when
   * the buffer passes 64 KB); true by default. Node writes to pipes (a container's stdout)
   * synchronously, so this keeps the writes off the request path.
   */
  readonly isBuffered?: boolean;
}

const MAX_BUFFER = 64 * 1024;

/**
 * Writes one line per record, JSON or text, to stdout (or another stream): what a container
 * platform collects. The default log writer of `@leyyo/node`.
 */
export class StdoutWriterProvider extends LogWriterProvider<Writable> {
  readonly formats: readonly LogFormat[] = ['json', 'text'];
  readonly native: Writable;
  readonly #isBuffered: boolean;
  #buffer: string[] = [];
  #size = 0;
  #scheduled: NodeJS.Immediate | undefined;

  /** Writes to the given stream, or to `process.stdout`. */
  constructor(options: StdoutWriterProviderOptions = {}) {
    super('stdout', options);
    this.native = options.stream ?? process.stdout;
    this.#isBuffered = options.isBuffered ?? true;
    if (this.#isBuffered && options.stream === undefined) {
      // Lines still in the buffer are written when the process ends.
      process.once('exit', () => {
        this.#drain();
      });
    }
  }

  /** Writes the buffered lines and waits until the stream took them. */
  override flush(): Promise<void> {
    this.#drain();
    if (!this.native.writableNeedDrain) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.native.once('drain', () => {
        resolve();
      });
    });
  }

  protected write(line: LogLine, format: LogFormat): void {
    const text = `${format === 'json' ? this.json(line) : this.text(line)}\n`;
    if (!this.#isBuffered) {
      this.native.write(text);
      return;
    }
    this.#buffer.push(text);
    this.#size += text.length;
    if (this.#size >= MAX_BUFFER) {
      this.#drain();
    } else {
      this.#scheduled ??= setImmediate(() => {
        this.#drain();
      });
    }
  }

  #drain(): void {
    if (this.#scheduled !== undefined) {
      clearImmediate(this.#scheduled);
      this.#scheduled = undefined;
    }
    if (this.#buffer.length === 0) {
      return;
    }
    const chunk = this.#buffer.join('');
    this.#buffer = [];
    this.#size = 0;
    this.native.write(chunk);
  }
}
