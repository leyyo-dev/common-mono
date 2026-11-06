import { stereotypes } from '../registry/stereotype.ts';
import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { ErrorDef } from '../errors/error-def.ts';
import { container as globalContainer, keyLabel, type Container } from '../di/container.ts';
import { overridesOf } from '../di/override.ts';
import { resolveKey } from '../di/token.ts';
import { resolveForward } from '../registry/forward.ts';
import { stableTopologicalSort, type OrderConstraint } from '../registry/order.ts';
import { registry as globalRegistry, type AnyClass, type Registry } from '../registry/registry.ts';
import { hookDefOf, hooksOf, type HookStage } from './hooks.ts';
import { callScope, runInScope } from '../handler/scope.ts';
import { appCall } from '../asl/call.ctx.ts';
import { logger, type Logger } from '../log/logger.ts';
import { provider } from '../provider/pool.ts';
import { config as globalConfig, type ConfigEngine } from '../config/engine.ts';
import { settings as globalSettings, type SettingsEngine } from '../config/settings.ts';
import { finishSetup } from './setup.ts';

/**
 * Stages of the application, in order. `config` is reserved for the config engine.
 * `failed` is the end of a start that did not succeed.
 */
export type LifecycleState =
  | 'define'
  | 'config'
  | 'bootstrap'
  | 'lock'
  | 'ready'
  | 'running'
  | 'draining'
  | 'shutdown'
  | 'failed';

const NEXT: Readonly<Record<LifecycleState, readonly LifecycleState[]>> = {
  define: ['config'],
  config: ['bootstrap', 'failed'],
  bootstrap: ['lock', 'failed'],
  lock: ['ready', 'failed'],
  ready: ['running', 'failed'],
  running: ['draining'],
  draining: ['shutdown'],
  shutdown: [],
  failed: [],
};

/** Result of one hook call. */
export interface HookReport {
  readonly stage: HookStage;
  /** FQN or name of the class. */
  readonly target: string;
  readonly member: string;
  readonly durationMs: number;
  /** Set when the hook failed or ran out of time. */
  readonly error?: BaseError;
}

/** Options of a lifecycle. */
export interface LifecycleOptions {
  /** Container whose instances take part; the global container by default. */
  readonly container?: Container;
  /** Registry locked at the lock stage; the global registry by default. */
  readonly registry?: Registry;
  /** Time limit of each hook unless the hook sets its own; 10 seconds by default. */
  readonly hookTimeoutMs?: number;
  /** Time limit of the whole shutdown (drain and shutdown hooks); 30 seconds by default. */
  readonly stopTimeoutMs?: number;
  /** Config loaded at the config stage (remote sources at bootstrap); the global one by default. */
  readonly config?: ConfigEngine;
  /**
   * Settings loaded at the config stage (settings servers at bootstrap) and watched while running;
   * the global ones by default.
   */
  readonly settings?: SettingsEngine;
}

/** A lifecycle hook threw. */
@ErrorDef({
  message: '{{stage}} hook {{target}}.{{member}} failed',
  fqn: 'leyyo.core.LifecycleHookError',
})
export class LifecycleHookError extends BaseError {}

/** A lifecycle hook did not finish within its time limit. */
@ErrorDef({
  message: '{{stage}} hook {{target}}.{{member}} did not finish within {{timeoutMs}} ms',
  fqn: 'leyyo.core.LifecycleTimeoutError',
})
export class LifecycleTimeoutError extends BaseError {}

const ALL_STAGES: readonly HookStage[] = ['bootstrap', 'ready', 'drain', 'shutdown'];
const STOP_STAGES: readonly HookStage[] = ['drain', 'shutdown'];

/**
 * The members of `Lifecycle` only leyyo packages use: its `$leyyo` view.
 * @internal
 */
export interface LifecycleLeyyo {
  /** Makes the start wait for a promise when it is started before `running` (`defer`, `Unit.load`); later it is ignored. */
  track(promise: Promise<unknown>): void;
  /** When a unit loaded now joins the lifecycle: `later` before the start, `now` while ready or running, `never` during a start or after a stop. */
  unitTiming(): 'later' | 'now' | 'never';
  /** Brings the classes of a unit loaded while the application runs into the lifecycle; throws the first hook error. */
  join(classes: readonly AnyClass[]): Promise<void>;
  /** Runs the shutdown hooks of the created classes of a unit that failed to load; never throws. */
  leave(classes: readonly AnyClass[]): Promise<void>;
}

/**
 * Lifecycle of an application: `define → config → bootstrap → lock → ready → running → draining
 * → shutdown`. Start stops at the first failure; the instances created so far are then shut down
 * and the state becomes `failed`. Stop never throws: every hook runs, failures are reported.
 * Hooks run in dependency order at start and in reverse order at stop. Signals are not handled
 * here; a transport or an infrastructure package calls `stop()`.
 */
export class Lifecycle {
  #view: LifecycleLeyyo | undefined;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): LifecycleLeyyo {
    if (this.#view === undefined) {
      this.#view = {
        track: (promise) => {
          this.#track(promise);
        },
        unitTiming: () => this.#unitTiming,
        join: (classes) => this.#join(classes),
        leave: (classes) => this.#leave(classes),
      };
    }
    return this.#view;
  }

  readonly #container: Container;
  readonly #registry: Registry;
  readonly #hookTimeoutMs: number;
  readonly #stopTimeoutMs: number;
  readonly #config: ConfigEngine;
  readonly #settings: SettingsEngine;
  /** Stops watching the settings files. */
  #unwatch: (() => void) | undefined;
  readonly #reports: HookReport[] = [];
  #state: LifecycleState = 'define';
  #stopping: Promise<readonly HookReport[]> | undefined;
  /** Loads started before `running`; the start waits for them. */
  #pending: Promise<unknown>[] = [];

  /** Creates a lifecycle; see `LifecycleOptions`. */
  constructor(options: LifecycleOptions = {}) {
    this.#container = options.container ?? globalContainer;
    this.#registry = options.registry ?? globalRegistry;
    this.#hookTimeoutMs = options.hookTimeoutMs ?? 10_000;
    this.#stopTimeoutMs = options.stopTimeoutMs ?? 30_000;
    this.#config = options.config ?? globalConfig;
    this.#settings = options.settings ?? globalSettings;
  }

  /** The current stage. */
  get state(): LifecycleState {
    return this.#state;
  }

  /** Results of every hook called so far, in call order. */
  get reports(): readonly HookReport[] {
    return this.#reports;
  }

  /**
   * Starts the application: resolves the providers, creates the instances that have hooks, runs
   * the bootstrap hooks, locks the registry and the container, runs the ready hooks.
   * @throws {DeveloperError} `leyyo.core.lifecycle.invalid-transition` unless the state is `define`.
   * @throws {BaseError} The first error of the start (a `MultipleError` of providers, a hook error...).
   */
  start(): Promise<void> {
    // With a call scope, the start and its hooks run in an `app` context.
    return runInScope('app', () => this.#start());
  }

  async #start(): Promise<void> {
    const started = performance.now();
    // Lines written while starting wait until the log providers and format are known.
    logger.$leyyo.hold();
    this.#moveTo('config');
    try {
      if (!this.#config.isLoaded) {
        this.#config.load();
        this.#logConfig();
      }
      if (!this.#settings.isLoaded) {
        for (const warning of this.#settings.load()) {
          log().warn('settings match no class', { warning });
        }
      }
      logger.verify();
      provider.verify();
      logger.$leyyo.release();
      this.#moveTo('bootstrap');
      await this.#config.loadRemote();
      await this.#settings.loadRemote();
      await this.#container.init();
      // Every class with a hook is eager: a lazy one would miss its hooks.
      const targets = this.#targets(ALL_STAGES);
      for (const cls of targets) {
        this.#container.get(cls);
      }
      await this.#runStage('bootstrap', targets, false, Number.POSITIVE_INFINITY);
      this.#moveTo('lock');
      this.#registry.lock();
      this.#container.lock();
      this.#moveTo('ready');
      await this.#runStage('ready', targets, false, Number.POSITIVE_INFINITY);
      await this.#settlePending();
      // Classes loaded after the lock (ready hooks, deferred loads) are checked before running.
      this.#registry.check();
      finishSetup();
      this.#moveTo('running');
      this.#unwatch = this.#settings.watch();
      provider.print();
      printOverrides();
      log().debug('stereotypes', { counts: stereotypes.report() });
      log().info('application started', { durationMs: Math.round(performance.now() - started) });
    } catch (e) {
      logger.$leyyo.release();
      await this.#shutdownCreated();
      this.#state = 'failed';
      throw e;
    }
  }

  /**
   * Runs a load that belongs to the setup, e.g. `lifecycle.defer(() => import('./reports.ts'))`
   * in a hook that does not wait for it. Started before `running`, the start waits for it and
   * fails with its error, so a broken module stops the start instead of failing later. Started
   * later, it just runs. A load that nobody waits for is never seen by the start.
   */
  defer<T>(load: () => Promise<T>): Promise<T> {
    const promise = load();
    this.#track(promise);
    return promise;
  }

  /**
   * Makes the start wait for a promise when it is started before `running` (`defer`,
   * `Unit.load`); later it is ignored.
   * @internal
   */
  #track(promise: Promise<unknown>): void {
    if (this.#isStarting) {
      // The start reads the error; this copy keeps an unwaited failure from being unhandled.
      promise.catch(() => undefined);
      this.#pending.push(promise);
    }
  }

  get #isStarting(): boolean {
    return ['define', 'config', 'bootstrap', 'lock', 'ready'].includes(this.#state);
  }

  /** Waits for the tracked loads, also those started while waiting; throws the first error. */
  async #settlePending(): Promise<void> {
    while (this.#pending.length > 0) {
      const batch = this.#pending;
      this.#pending = [];
      const results = await Promise.allSettled(batch);
      const failed = results.find((r) => r.status === 'rejected');
      if (failed !== undefined) {
        throw failed.reason;
      }
    }
  }

  /**
   * Shuts the application down: runs the drain hooks, then the shutdown hooks, both in reverse
   * dependency order, within `stopTimeoutMs` in total. Calling it again returns the same result.
   * @returns The reports of this shutdown.
   * @throws {DeveloperError} `leyyo.core.lifecycle.invalid-transition` before `running`.
   */
  stop(): Promise<readonly HookReport[]> {
    if (this.#stopping === undefined) {
      if (!NEXT[this.#state].includes('draining')) {
        return Promise.reject(
          new DeveloperError(
            'leyyo.core.lifecycle.invalid-transition',
            `Lifecycle cannot move from ${this.#state} to draining`,
            { from: this.#state, to: 'draining' },
          ),
        );
      }
      this.#stopping = runInScope('app', () => this.#stop());
    }
    return this.#stopping;
  }

  /**
   * When a unit loaded now joins the lifecycle: `later` before the start (the start covers it),
   * `now` while the application is ready or running, `never` during a start or after a stop.
   * @internal
   */
  get #unitTiming(): 'later' | 'now' | 'never' {
    switch (this.#state) {
      case 'define':
        return 'later';
      case 'ready':
      case 'running':
        return 'now';
      case 'config':
      case 'bootstrap':
      case 'lock':
      case 'draining':
      case 'shutdown':
      case 'failed':
        return 'never';
    }
  }

  /**
   * Brings the classes of a unit loaded while the application runs into the lifecycle: creates
   * those with hooks and runs their bootstrap and ready hooks, in dependency order.
   * @throws {BaseError} The first hook error.
   * @internal
   */
  async #join(classes: readonly AnyClass[]): Promise<void> {
    const targets = this.#withHooks(classes, ALL_STAGES);
    for (const cls of targets) {
      this.#container.get(cls);
    }
    await this.#runStage('bootstrap', targets, false, Number.POSITIVE_INFINITY);
    await this.#runStage('ready', targets, false, Number.POSITIVE_INFINITY);
  }

  /**
   * Runs the shutdown hooks of the created classes of a unit that failed to load; never throws.
   * @internal
   */
  async #leave(classes: readonly AnyClass[]): Promise<void> {
    const targets = this.#withHooks(classes, STOP_STAGES).filter((cls) =>
      this.#container.isResolved(cls),
    );
    await this.#runStage('shutdown', targets, true, performance.now() + this.#stopTimeoutMs).catch(
      () => undefined,
    );
  }

  /** Back to `define` with no reports. Only for tests. */
  $testReset(): void {
    this.#state = 'define';
    this.#reports.length = 0;
    this.#stopping = undefined;
  }

  async #stop(): Promise<readonly HookReport[]> {
    const from = this.#reports.length;
    this.#unwatch?.();
    this.#unwatch = undefined;
    this.#moveTo('draining');
    const deadline = performance.now() + this.#stopTimeoutMs;
    const targets = this.#targets(STOP_STAGES).filter((cls) => this.#container.isResolved(cls));
    await this.#runStage('drain', targets, true, deadline);
    await this.#runStage('shutdown', targets, true, deadline);
    this.#moveTo('shutdown');
    const reports = this.#reports.slice(from);
    log().info('application stopped', {
      hooks: reports.length,
      failed: reports.filter((r) => r.error !== undefined).length,
    });
    // The last step: asynchronous providers write what they still hold.
    await logger.flush();
    return reports;
  }

  /** Logs the warnings and a summary of the config report once, after the load. */
  #logConfig(): void {
    for (const warning of this.#config.warnings) {
      log().warn('config key matches no field', { warning });
    }
    const counts: Record<string, number> = {};
    for (const line of this.#config.report()) {
      counts[line.status] = (counts[line.status] ?? 0) + 1;
    }
    log().info('config loaded', counts);
  }

  /** After a failed start: shuts down the instances created so far, never throws. */
  async #shutdownCreated(): Promise<void> {
    const targets = this.#targets(STOP_STAGES).filter((cls) => this.#container.isResolved(cls));
    await this.#runStage('shutdown', targets, true, performance.now() + this.#stopTimeoutMs).catch(
      () => undefined,
    );
  }

  #moveTo(next: LifecycleState): void {
    if (!NEXT[this.#state].includes(next)) {
      throw new DeveloperError(
        'leyyo.core.lifecycle.invalid-transition',
        `Lifecycle cannot move from ${this.#state} to ${next}`,
        { from: this.#state, to: next },
      );
    }
    this.#state = next;
    if (callScope()?.kind === 'app') {
      appCall.set('stage', next);
    }
  }

  /** The given classes that the container sees and that have hooks of the stages, in order. */
  #withHooks(classes: readonly AnyClass[], stages: readonly HookStage[]): AnyClass[] {
    const known = new Set(this.#targets(stages));
    return this.#container.order(classes.filter((cls) => known.has(resolveForward(cls))));
  }

  /** Classes with hooks of the stages, in dependency order. */
  #targets(stages: readonly HookStage[]): AnyClass[] {
    const classes = new Set(stages.flatMap((stage) => this.#container.classesBy(hookDefOf(stage))));
    return this.#container.order([...classes]);
  }

  async #runStage(
    stage: HookStage,
    ordered: readonly AnyClass[],
    isStopping: boolean,
    deadline: number,
  ): Promise<void> {
    const withHooks = ordered.filter((cls) => hooksOf(cls, stage).length > 0);
    const base = isStopping ? [...withHooks].reverse() : withHooks;
    const constraints: OrderConstraint<AnyClass>[] = base.flatMap((cls) =>
      hooksOf(cls, stage).flatMap((hook) =>
        (hook.options.after ?? []).map((ref) => ({
          before: resolveForward(resolveKey(ref)) as AnyClass,
          after: cls,
          source: `@${stage} ${keyLabel(cls)}.${hook.member}`,
        })),
      ),
    );
    for (const cls of stableTopologicalSort(base, constraints)) {
      for (const hook of hooksOf(cls, stage)) {
        const remaining = deadline - performance.now();
        const timeoutMs = Math.max(
          0,
          Math.min(hook.options.timeoutMs ?? this.#hookTimeoutMs, remaining),
        );
        const report = await this.#invoke(stage, cls, hook.member, timeoutMs);
        this.#reports.push(report);
        if (report.error !== undefined) {
          if (!isStopping) {
            // Thrown to the caller of `start`, which handles (and logs) it.
            throw report.error;
          }
          // Stopping goes on after a failed hook, so its error is logged here.
          log().error('lifecycle hook failed', report.error, {
            stage: report.stage,
            target: report.target,
            member: report.member,
          });
        }
      }
    }
  }

  async #invoke(
    stage: HookStage,
    cls: AnyClass,
    member: string,
    timeoutMs: number,
  ): Promise<HookReport> {
    const target = keyLabel(cls);
    const started = performance.now();
    const params = { stage, target, member };
    let error: BaseError | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const instance = this.#container.get(cls) as Record<string, unknown>;
      const method = instance[member];
      if (typeof method !== 'function') {
        throw new DeveloperError(
          'leyyo.core.lifecycle.invalid-hook',
          `${target}.${member} is not a method`,
          params,
        );
      }
      const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new LifecycleTimeoutError({ ...params, timeoutMs: Math.round(timeoutMs) }));
        }, timeoutMs);
        // Node keeps the process alive for a pending timer; browsers have no unref.
        (timer as { unref?: () => void } | undefined)?.unref?.();
      });
      await Promise.race([Promise.resolve().then(() => method.call(instance) as unknown), timeout]);
    } catch (e) {
      error =
        e instanceof LifecycleTimeoutError || e instanceof DeveloperError
          ? e
          : LifecycleHookError.from(e, params);
    } finally {
      clearTimeout(timer);
    }
    return {
      stage,
      target,
      member,
      durationMs: performance.now() - started,
      ...(error === undefined ? {} : { error }),
    };
  }
}

/** The logger of the lifecycle; read when it writes, so its name is never cached. */
function log(): Logger {
  return logger.named('leyyo.core.Lifecycle');
}

const LIFECYCLE_KEY = Symbol.for('leyyo.core.lifecycle');

/** The lifecycle of the process; kept on globalThis, so a module reloaded in a test finds it again. */
export const lifecycle: Lifecycle = ((globalThis as Record<symbol, Lifecycle | undefined>)[
  LIFECYCLE_KEY
] ??= new Lifecycle());

/** Logs the overridden library classes once at start; an overrider that writes nothing is a warning. */
function printOverrides(): void {
  const list = overridesOf();
  if (list.length === 0) {
    return;
  }
  const named = logger.named('leyyo.core.Overrider');
  named.info('overrides', {
    overrides: list.map((o) => ({
      target: o.target.name,
      overrider: o.overrider.name,
      members: o.members,
    })),
  });
  for (const o of list.filter((i) => i.members.length === 0)) {
    named.warn('overrider writes no member of its target', {
      target: o.target.name,
      overrider: o.overrider.name,
    });
  }
}
