import {
  LogWriterProvider,
  type LogFormat,
  type LogLine,
  type LogWriterProviderOptions,
} from '@leyyo/core';
import { pino, type DestinationStream } from 'pino';

/** pino's transport options: one target, several targets or a pipeline, run in worker threads. */
export type PinoTransportOptions = Parameters<typeof pino.transport>[0];

/** How pino writes: through transports, or to a destination. */
export interface PinoWriterOptions {
  /** pino transports (`pino.transport`): targets in worker threads, several at once. */
  readonly transport?: PinoTransportOptions;
  /**
   * Where to write when there is no transport: a stream, a file path or a file descriptor;
   * stdout (descriptor 1) by default, written asynchronously by `pino.destination`.
   */
  readonly destination?: DestinationStream | string | number;
  /** Writes synchronously instead (`pino.destination`'s `sync`); false by default. */
  readonly sync?: boolean;
}

/** A stream that can be flushed, as pino's destinations and transports can. */
interface Flushable {
  flush(callback: (error?: Error | null) => void): void;
}

/**
 * Writes log lines with pino's writing machinery: its fast asynchronous destination
 * (`pino.destination`) and its transports (`pino.transport`: several targets at once, in worker
 * threads off the main loop). Leyyo builds and masks every line in the active schema; pino only
 * writes it, so a line is exactly the schema's JSON. JSON only.
 * `provider.define(new PinoWriterProvider({}, { transport: { target: 'pino/file' } }))`.
 */
export class PinoWriterProvider extends LogWriterProvider<DestinationStream> {
  readonly formats: readonly LogFormat[] = ['json'];
  readonly native: DestinationStream;

  /** Takes the Leyyo options of a log writer, then how pino writes. */
  constructor(options: LogWriterProviderOptions = {}, pinoOptions: PinoWriterOptions = {}) {
    super('pino', options);
    const { transport, destination, sync } = pinoOptions;
    if (transport !== undefined) {
      this.native = pino.transport(transport);
    } else if (typeof destination === 'object') {
      this.native = destination;
    } else {
      this.native = pino.destination({ dest: destination ?? 1, sync: sync ?? false });
    }
  }

  /** Waits until pino has written what it holds. */
  override flush(): Promise<void> {
    const stream = this.native as Partial<Flushable>;
    if (typeof stream.flush !== 'function') {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      try {
        stream.flush?.(() => {
          resolve();
        });
      } catch {
        // A destination that is not ready yet has nothing to flush.
        resolve();
      }
    });
  }

  protected write(line: LogLine): void {
    this.native.write(`${this.json(line)}\n`);
  }
}
