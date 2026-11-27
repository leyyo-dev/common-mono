import type { MessagePort } from 'node:worker_threads';
import type {
  MetricBackend,
  MetricCounter,
  MetricGauge,
  MetricHistogram,
  MetricLabels,
  MetricSpec,
} from '../infra/metric-factory.ts';
import { metricFactory } from '../infra/metric-factory.ts';
import type { LogFormat } from '../log/log-format.ts';
import { logger } from '../log/logger.ts';
import { LogWriterProvider, type LogLine } from '../log/provider.ts';
import type { FromWorkerMessage } from './messages.ts';

/**
 * The log writer of an isolated worker: every line, built and masked in the worker, goes to the
 * main thread as a message and is written there by the writer of the process, so the process has
 * one writer.
 */
class ParentLogWriter extends LogWriterProvider<MessagePort> {
  readonly formats: readonly LogFormat[] = ['text', 'json'];
  readonly native: MessagePort;

  constructor(port: MessagePort) {
    super('isolated-parent', undefined);
    this.native = port;
  }

  protected write(line: LogLine): void {
    send(this.native, { type: 'log', record: line.record });
  }
}

/** One metric of an isolated worker: each measurement goes to the main thread. */
class ParentMetric implements MetricCounter, MetricHistogram, MetricGauge {
  constructor(
    private readonly _port: MessagePort,
    private readonly _kind: 'counter' | 'histogram' | 'gauge',
    private readonly _spec: MetricSpec,
  ) {}

  inc(labels: MetricLabels, value?: number): void {
    this._send('inc', labels, value);
  }

  dec(labels: MetricLabels, value?: number): void {
    this._send('dec', labels, value);
  }

  observe(labels: MetricLabels, value: number): void {
    this._send('observe', labels, value);
  }

  private _send(op: 'inc' | 'dec' | 'observe', labels: MetricLabels, value?: number): void {
    send(this._port, { type: 'metric', kind: this._kind, spec: this._spec, op, labels, value });
  }
}

/** The metrics backend of an isolated worker: the metrics of the main thread, one `/metrics`. */
class ParentMetricBackend implements MetricBackend {
  constructor(private readonly _port: MessagePort) {}

  createCounter(spec: MetricSpec): MetricCounter {
    return new ParentMetric(this._port, 'counter', spec);
  }

  createHistogram(spec: MetricSpec): MetricHistogram {
    return new ParentMetric(this._port, 'histogram', spec);
  }

  createGauge(spec: MetricSpec): MetricGauge {
    return new ParentMetric(this._port, 'gauge', spec);
  }
}

/** Posts a message to the main thread; a port already closed (the worker ending) drops it. */
function send(port: MessagePort, message: FromWorkerMessage): void {
  try {
    port.postMessage(message);
  } catch {
    // The main thread terminates the worker; nothing is left to tell.
  }
}

/**
 * Ties an isolated worker to the main thread: its log lines and its metrics go there.
 * @internal
 */
export interface IsolatedWorkerBridge {
  /** Attaches the log writer and the metrics backend that send to `port`. */
  attach(port: MessagePort): void;
  /** Posts a message to the main thread. */
  send(port: MessagePort, message: FromWorkerMessage): void;
}

class IsolatedWorkerBridgeImpl implements IsolatedWorkerBridge {
  attach(port: MessagePort): void {
    logger.$leyyo.attachWriter(new ParentLogWriter(port));
    metricFactory.use(new ParentMetricBackend(port));
  }

  send(port: MessagePort, message: FromWorkerMessage): void {
    send(port, message);
  }
}

/**
 * The bridge of an isolated worker.
 * @internal
 */
export const isolatedWorkerBridge: IsolatedWorkerBridge = new IsolatedWorkerBridgeImpl();
