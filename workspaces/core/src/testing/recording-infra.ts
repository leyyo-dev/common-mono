import {
  drainNeeds,
  healthChecks,
  metricFactory,
  type DrainBackend,
  type HealthBackend,
  type HealthCheckSpec,
  type MetricBackend,
  type MetricCounter,
  type MetricGauge,
  type MetricHistogram,
  type MetricLabels,
  type MetricSpec,
} from '../index.ts';

/** One measurement a recorded metric took. */
export interface MetricCall {
  /** `inc` (a counter or a gauge), `dec` (a gauge) or `observe` (a histogram). */
  readonly op: 'inc' | 'dec' | 'observe';
  readonly labels: MetricLabels;
  /** The value; `1` for an `inc` or `dec` without one. */
  readonly value: number;
}

/** A metric created in a recording infra, with every measurement it took. */
export interface RecordedMetric {
  readonly kind: 'counter' | 'histogram' | 'gauge';
  readonly spec: MetricSpec;
  /** The measurements, in order. */
  readonly calls: readonly MetricCall[];
}

/**
 * Health, metrics and drain needs in memory (`testTool.infra()`), plugged into `healthChecks`,
 * `metricFactory` and `drainNeeds` in place of `@leyyo/app-infra`: a test reads what a package
 * registered, created, measured and told.
 */
export interface RecordingInfra {
  /** The registered health checks by name. */
  readonly checks: ReadonlyMap<string, HealthCheckSpec>;
  /** The created metrics by name. */
  readonly metrics: ReadonlyMap<string, RecordedMetric>;
  /** The drain needs by owner, in milliseconds. */
  readonly needs: ReadonlyMap<string, number>;
  /** The status of the readiness report `healthChecks.isReady()` reads; `UP` by default. */
  status: 'UP' | 'DEGRADED' | 'DOWN';
}

/** A metric of the recording infra: keeps its measurements. */
class RecordingMetric implements MetricCounter, MetricHistogram, MetricGauge, RecordedMetric {
  readonly kind: RecordedMetric['kind'];
  readonly spec: MetricSpec;
  readonly calls: MetricCall[] = [];

  constructor(kind: RecordedMetric['kind'], spec: MetricSpec) {
    this.kind = kind;
    this.spec = spec;
  }

  inc(labels: MetricLabels, value = 1): void {
    this.calls.push({ op: 'inc', labels, value });
  }

  dec(labels: MetricLabels, value = 1): void {
    this.calls.push({ op: 'dec', labels, value });
  }

  observe(labels: MetricLabels, value: number): void {
    this.calls.push({ op: 'observe', labels, value });
  }
}

/**
 * The backends of the recording infra in one object; `testTool.infra()` creates it.
 * @internal
 */
export class RecordingInfraImpl
  implements RecordingInfra, HealthBackend, MetricBackend, DrainBackend
{
  readonly checks = new Map<string, HealthCheckSpec>();
  readonly metrics = new Map<string, RecordingMetric>();
  readonly needs = new Map<string, number>();
  status: RecordingInfra['status'] = 'UP';

  /** Plugs the backends into the core. */
  plug(): this {
    healthChecks.use(this);
    metricFactory.use(this);
    drainNeeds.use(this);
    return this;
  }

  /**
   *
   */
  register(check: HealthCheckSpec): void {
    this.checks.set(check.name, check);
  }

  /**
   *
   */
  check(): Promise<{ readonly status: string }> {
    return Promise.resolve({ status: this.status });
  }

  /**
   *
   */
  createCounter(spec: MetricSpec): MetricCounter {
    return this._keep(new RecordingMetric('counter', spec));
  }

  /**
   *
   */
  createHistogram(spec: MetricSpec): MetricHistogram {
    return this._keep(new RecordingMetric('histogram', spec));
  }

  /**
   *
   */
  createGauge(spec: MetricSpec): MetricGauge {
    return this._keep(new RecordingMetric('gauge', spec));
  }

  /**
   *
   */
  need(owner: string, ms: number): void {
    this.needs.set(owner, ms);
  }

  private _keep(metric: RecordingMetric): RecordingMetric {
    this.metrics.set(metric.spec.name, metric);
    return metric;
  }
}
