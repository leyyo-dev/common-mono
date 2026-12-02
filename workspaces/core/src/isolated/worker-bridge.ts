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
import type { FromWorkerMessage, IsolatedMeasurement } from './messages.ts';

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

/**
 * The measurements of an isolated worker not sent yet: those of a turn of the event loop go to the
 * main thread in one message, sent at the end of the turn, or before any other message, so the
 * main thread has them before the answer and before the worker ends.
 */
class MeasurementBatch {
  private _items: IsolatedMeasurement[] = [];
  private _isScheduled = false;

  constructor(private readonly _port: MessagePort) {}

  add(item: IsolatedMeasurement): void {
    this._items.push(item);
    if (!this._isScheduled) {
      this._isScheduled = true;
      setImmediate(() => {
        this.flush();
      }).unref();
    }
  }

  flush(): void {
    this._isScheduled = false;
    if (this._items.length === 0) {
      return;
    }
    const items = this._items;
    this._items = [];
    post(this._port, { type: 'metrics', items });
  }
}

/** The batch of each port; one per worker. */
const batches = new WeakMap<MessagePort, MeasurementBatch>();

/** One metric of an isolated worker: its measurements go to the main thread in batches. */
class ParentMetric implements MetricCounter, MetricHistogram, MetricGauge {
  constructor(
    private readonly _batch: MeasurementBatch,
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
    this._batch.add({ kind: this._kind, spec: this._spec, op, labels, value });
  }
}

/** The metrics backend of an isolated worker: the metrics of the main thread, one `/metrics`. */
class ParentMetricBackend implements MetricBackend {
  constructor(private readonly _batch: MeasurementBatch) {}

  createCounter(spec: MetricSpec): MetricCounter {
    return new ParentMetric(this._batch, 'counter', spec);
  }

  createHistogram(spec: MetricSpec): MetricHistogram {
    return new ParentMetric(this._batch, 'histogram', spec);
  }

  createGauge(spec: MetricSpec): MetricGauge {
    return new ParentMetric(this._batch, 'gauge', spec);
  }
}

/**
 * Posts a message to the main thread, the measurements not sent yet first, so they come before an
 * answer or the end of the worker.
 */
function send(port: MessagePort, message: FromWorkerMessage): void {
  batches.get(port)?.flush();
  post(port, message);
}

/** Posts a message to the main thread; a port already closed (the worker ending) drops it. */
function post(port: MessagePort, message: FromWorkerMessage): void {
  try {
    port.postMessage(message);
  } catch {
    // The main thread terminates the worker; nothing is left to tell.
  }
}

/**
 * Ties an isolated worker to the main thread: its log lines and its metrics go there (the
 * measurements of a turn of the event loop in one message).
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
    const batch = new MeasurementBatch(port);
    batches.set(port, batch);
    logger.$leyyo.attachWriter(new ParentLogWriter(port));
    metricFactory.use(new ParentMetricBackend(batch));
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
