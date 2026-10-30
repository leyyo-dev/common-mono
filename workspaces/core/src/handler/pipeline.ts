import type { DurationLimits, DurationReport } from './duration.ts';
import { durationLimits } from './duration.ts';
import type { MiddlewareDef, MiddlewareKind } from './middleware.ts';

/** A middleware added for the whole application, with its options. */
export interface AppMiddleware {
  readonly def: MiddlewareDef<unknown, MiddlewareKind>;
  readonly options: unknown;
}

/** Settings of `PipelineSettings.configure`. */
export interface PipelineConfig {
  /** Default time limits of every handler; classes and methods override them with `@Duration`. */
  readonly durationLimits?: DurationLimits;
  /**
   * Called after every handler call with its duration, instead of the default: a log line at the
   * level of the duration's kind (`expected` at `debug`).
   */
  readonly onDuration?: (report: DurationReport) => void;
}

/**
 * Application-wide parts of the handler pipeline: middleware for every handler (each joins only
 * the contexts it lists) and the duration settings. Set at startup, before handlers are compiled.
 */
export class PipelineSettings {
  readonly #middleware: AppMiddleware[] = [];
  #durationLimits: DurationLimits = {};
  #onDuration: ((report: DurationReport) => void) | undefined;

  /**
   * Adds a middleware for every handler of the contexts it lists, e.g.
   * `pipeline.use(registry.get(Authenticate))`. App middleware runs before class and method ones.
   */
  use<O>(
    def: MiddlewareDef<O, MiddlewareKind>,
    ...args: undefined extends O ? [options?: O] : [options: O]
  ): this {
    this.#middleware.push({
      def: def as MiddlewareDef<unknown, MiddlewareKind>,
      options: def.resolveOptions(args[0]),
    });
    return this;
  }

  /** Sets the duration defaults and the duration hook. */
  configure(config: PipelineConfig): this {
    if (config.durationLimits !== undefined) {
      durationLimits.validate(config.durationLimits);
      this.#durationLimits = config.durationLimits;
    }
    if (config.onDuration !== undefined) {
      this.#onDuration = config.onDuration;
    }
    return this;
  }

  /** The application-wide middleware, in the order they were added. */
  get middleware(): readonly AppMiddleware[] {
    return this.#middleware;
  }

  /** The default time limits. */
  get durationLimits(): DurationLimits {
    return this.#durationLimits;
  }

  /** The duration hook, if any. */
  get onDuration(): ((report: DurationReport) => void) | undefined {
    return this.#onDuration;
  }

  /** Forgets every setting. Only for tests. */
  $testReset(): void {
    this.#middleware.length = 0;
    this.#durationLimits = {};
    this.#onDuration = undefined;
  }
}

const PIPELINE_KEY = Symbol.for('leyyo.core.pipeline');

/** The application's pipeline settings; kept on globalThis, so a module reloaded in a test finds them again. */
export const pipeline: PipelineSettings = ((
  globalThis as Record<symbol, PipelineSettings | undefined>
)[PIPELINE_KEY] ??= new PipelineSettings());
