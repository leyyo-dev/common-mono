import { DeveloperError } from '../errors/base.error.ts';

/** The labels of a measurement: a value for every label name of the metric. */
export type MetricLabels = Readonly<Record<string, string>>;

/** What a metric is: its name, its help text and the names of its labels. */
export interface MetricSpec {
  /** snake_case, `<area>_<name>_<unit>`: `broker_messages_published_total`. */
  readonly name: string;
  /** What it measures, shown by the metrics endpoint. */
  readonly help: string;
  /** snake_case; never an unbounded value (an id, an email, a URL) as a label. */
  readonly labelNames: readonly string[];
}

/** A counter: a value that only goes up. */
export interface MetricCounter {
  /** Adds `value` (1 by default) under the labels. */
  inc(labels: MetricLabels, value?: number): void;
}

/** A histogram: the distribution of measured values, durations in seconds. */
export interface MetricHistogram {
  /** Records a value under the labels. */
  observe(labels: MetricLabels, value: number): void;
}

/** A gauge: a value that goes up and down (open connections). */
export interface MetricGauge {
  /** Adds `value` (1 by default) under the labels. */
  inc(labels: MetricLabels, value?: number): void;
  /** Takes away `value` (1 by default) under the labels. */
  dec(labels: MetricLabels, value?: number): void;
}

/** One series of a metric as it is now: its labels and its value. */
export interface MetricSample {
  readonly labels: MetricLabels;
  /** The value: the running total of a counter, the current value of a gauge. */
  readonly value: number;
}

/** One series of a histogram as it is now, cumulative since the start of the process. */
export interface MetricHistogramSample {
  readonly labels: MetricLabels;
  /** The number of values observed. */
  readonly count: number;
  /** The sum of the values observed. */
  readonly sum: number;
  /** The upper bounds of the buckets, ascending, without `+Inf`. */
  readonly bounds: readonly number[];
  /**
   * The number of values in each bucket on its own (not cumulative): one more than `bounds`, the
   * last for the values above the last bound.
   */
  readonly bucketCounts: readonly number[];
}

/** A metric as it is now, read from the metrics package (`metricFactory.collect()`). */
export type MetricSnapshot =
  | {
      readonly kind: 'counter' | 'gauge';
      readonly name: string;
      readonly help: string;
      readonly samples: readonly MetricSample[];
    }
  | {
      readonly kind: 'histogram';
      readonly name: string;
      readonly help: string;
      readonly samples: readonly MetricHistogramSample[];
    };

/**
 * Creates metrics; the shape packages create their metrics with, and the shape of the metrics
 * package plugged into the core (`metrics` of `@leyyo/app-infra`).
 */
export interface MetricBackend {
  /** A counter, e.g. `orders_created_total`. */
  createCounter(spec: MetricSpec): MetricCounter;
  /** A histogram, e.g. `orders_duration_seconds`. */
  createHistogram(spec: MetricSpec): MetricHistogram;
  /** A gauge, e.g. `websocket_connections`. */
  createGauge(spec: MetricSpec): MetricGauge;
  /**
   * Every metric of the backend as it is now, the process metrics included; a backend without it
   * is read by nobody else.
   */
  collect?(): Promise<readonly MetricSnapshot[]>;
}

/**
 * The members of `MetricFactory` only leyyo packages use: its `$leyyo` view.
 * @internal
 */
export interface MetricFactoryLeyyo {
  /**
   * The metric of the name, created when it is not yet: a metric of an isolated worker measured in
   * this process, which may have created it itself.
   * @throws {DeveloperError} `leyyo.core.metric-factory.duplicate` when it exists as another kind.
   */
  obtain(
    kind: 'counter' | 'histogram' | 'gauge',
    spec: MetricSpec,
  ): MetricCounter & MetricHistogram & MetricGauge;
}

/**
 * The metrics of the process: a package creates its metrics here, whenever it likes, and measures
 * with them. Nothing is measured until a metrics package is plugged in (`@leyyo/app-infra` does it
 * when the application imports it); the metrics created before are created in it then, and the
 * values measured before are lost.
 */
export interface MetricFactory extends MetricBackend {
  /**
   * Members only leyyo packages use.
   * @internal
   */
  readonly $leyyo: MetricFactoryLeyyo;
  /** Whether a metrics package is plugged in. */
  readonly isOn: boolean;
  /**
   * Every metric as it is now, read from the metrics package, for an exporter that sends them
   * elsewhere too (OTLP of `@leyyo/app-otel`); none without a metrics package or when it cannot
   * be read.
   */
  collect(): Promise<readonly MetricSnapshot[]>;
  /**
   * Plugs in the metrics package and creates in it the metrics created so far; a metrics package
   * does it once. The same backend again does nothing.
   * @throws {DeveloperError} `leyyo.core.metric-factory.taken` when another backend is plugged in.
   */
  use(backend: MetricBackend): void;
  /** Only for tests: forgets the metrics and unplugs the backend. */
  $testReset(): void;
}

/**
 * A metric or label name: snake_case (the leyyo naming of Prometheus metrics).
 * @see Prometheus exposition format
 */
const SNAKE_CASE = /^[a-z][a-z0-9_]*$/;

/** The kinds of metrics the factory creates. */
type MetricKind = 'counter' | 'histogram' | 'gauge';

/**
 * A metric created through the factory: measures nothing until it is bound to the metric of the
 * plugged-in backend.
 */
class BoundMetric implements MetricCounter, MetricHistogram, MetricGauge {
  readonly kind: MetricKind;
  readonly spec: MetricSpec;
  private _counter: MetricCounter | undefined;
  private _histogram: MetricHistogram | undefined;
  private _gauge: MetricGauge | undefined;

  constructor(kind: MetricKind, spec: MetricSpec) {
    this.kind = kind;
    this.spec = spec;
  }

  /** Creates the real metric in the backend. */
  bind(backend: MetricBackend): void {
    const spec = this.spec;
    switch (this.kind) {
      case 'counter':
        this._counter = backend.createCounter(spec);
        break;
      case 'histogram':
        this._histogram = backend.createHistogram(spec);
        break;
      case 'gauge':
        this._gauge = backend.createGauge(spec);
        break;
    }
  }

  inc(labels: MetricLabels, value?: number): void {
    // A counter and a gauge both count; only one of them is set.
    (this._counter ?? this._gauge)?.inc(labels, value);
  }

  dec(labels: MetricLabels, value?: number): void {
    this._gauge?.dec(labels, value);
  }

  observe(labels: MetricLabels, value: number): void {
    this._histogram?.observe(labels, value);
  }
}

class MetricFactoryImpl implements MetricFactory {
  private readonly _metrics = new Map<string, BoundMetric>();
  private _backend: MetricBackend | undefined;

  readonly $leyyo: MetricFactoryLeyyo = {
    obtain: (kind, spec) => {
      const known = this._metrics.get(spec.name);
      return known?.kind === kind ? known : this._create(kind, spec);
    },
  };

  get isOn(): boolean {
    return this._backend !== undefined;
  }

  createCounter(spec: MetricSpec): MetricCounter {
    return this._create('counter', spec);
  }

  createHistogram(spec: MetricSpec): MetricHistogram {
    return this._create('histogram', spec);
  }

  createGauge(spec: MetricSpec): MetricGauge {
    return this._create('gauge', spec);
  }

  async collect(): Promise<readonly MetricSnapshot[]> {
    return (await this._backend?.collect?.()) ?? [];
  }

  use(backend: MetricBackend): void {
    if (this._backend === backend) {
      return;
    }
    if (this._backend !== undefined) {
      throw new DeveloperError(
        'leyyo.core.metric-factory.taken',
        'A metrics package is plugged in already; only one may run',
        {
          hint: 'The metrics of the process live in one registry; a second metrics package would split them between two endpoints.',
          fix: 'Import one metrics package (@leyyo/app-infra) in the application; in a test, reset the core first (testResets.$testRun() or metricFactory.$testReset()).',
        },
      );
    }
    this._backend = backend;
    for (const metric of this._metrics.values()) {
      metric.bind(backend);
    }
  }

  $testReset(): void {
    this._metrics.clear();
    this._backend = undefined;
  }

  /**
   * Checks the names, keeps the metric and binds it at once when a backend is plugged in.
   * @throws {DeveloperError} `leyyo.core.metric-factory.invalid-name`,
   * `leyyo.core.metric-factory.duplicate`.
   */
  private _create(kind: MetricKind, spec: MetricSpec): BoundMetric {
    const wrong = [spec.name, ...spec.labelNames].find((n) => !SNAKE_CASE.test(n));
    if (wrong !== undefined) {
      throw new DeveloperError(
        'leyyo.core.metric-factory.invalid-name',
        `The metric "${spec.name}" has a name that is not snake_case: "${wrong}"`,
        {
          name: spec.name,
          wrong,
          hint: 'Metric and label names are snake_case, so every service writes them alike and Prometheus takes them.',
          fix: `Write "${wrong}" in snake_case, e.g. ${kind === 'histogram' ? "'orders_duration_seconds'" : "'orders_created_total'"} for a metric, 'status_code' for a label.`,
        },
      );
    }
    if (this._metrics.has(spec.name)) {
      throw new DeveloperError(
        'leyyo.core.metric-factory.duplicate',
        `A metric named "${spec.name}" is created already`,
        {
          name: spec.name,
          hint: 'A metric name is created once per process; a second create would split its values.',
          fix: `Create "${spec.name}" once (e.g. a field of a singleton) and share it, or give the second metric another name.`,
        },
      );
    }
    const metric = new BoundMetric(kind, spec);
    this._metrics.set(spec.name, metric);
    if (this._backend !== undefined) {
      metric.bind(this._backend);
    }
    return metric;
  }
}

/**
 * The metrics of the process: `metricFactory.createCounter({ name, help, labelNames })`;
 * `@leyyo/app-infra` plugs in its metrics service.
 */
export const metricFactory: MetricFactory = new MetricFactoryImpl();
