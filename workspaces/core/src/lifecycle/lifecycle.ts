import { hookTime } from './hook-time.ts';
import { isolated } from '../isolated/isolated.ts';
import { isolatedWorkerMode } from '../isolated/worker-mode.ts';
import { stereotypes } from '../registry/stereotype.ts';
import type { BaseError } from '../errors/base.error.ts';
import { ConfigLoadError } from '../config/config-load.error.ts';
import { StartCheckError } from './start-check.error.ts';
import { DeveloperError } from '../errors/base.error.ts';
import {
  container as globalContainer,
  keyLabel,
  type Container,
  type KeyRef,
} from '../di/container.ts';
import { overridesOf } from '../di/override.ts';
import { resolveKey } from '../di/token.ts';
import { resolveForward } from '../registry/forward.ts';
import { stableTopologicalSort, type OrderConstraint } from '../registry/order.ts';
import { registry as globalRegistry, type AnyClass, type Registry } from '../registry/registry.ts';
import { hookDefOf, hooksOf, type HookCall, type HookEntry, type HookStage } from './hooks.ts';
import { callScope, runInScope } from '../handler/scope.ts';
import { appCall, callHandler } from '../asl/call.ctx.ts';
import { propagation } from '../asl/propagation.ts';
import { logger } from '../log/logger.ts';
import { provider } from '../provider/pool.ts';
import { sourceNeeds } from '../provider/source-needs.ts';
import { fieldGuard, permissionCheck, securityNeeds } from '../auth/auth.ts';
import { CommonConfig } from '../config/common.config.ts';
import { deployment } from '../config/deployment.ts';
import { config as globalConfig, emitConfigWarning, type ConfigEngine } from '../config/engine.ts';
import { settings as globalSettings, type SettingsEngine } from '../config/settings.ts';
import { finishSetup } from './setup.ts';
import { CommandUsageError } from './command-usage.error.ts';
import { commands } from './commands.ts';
import { tasks, type TaskRequest } from './tasks.ts';
import { processHost } from './process-host.ts';
import { $leyyoExitWhenUncaught } from '../log/uncaught.ts';
import { errorReportHook } from '../log/error-report-hook.ts';
import { shutdownSignals } from './shutdown-signals.ts';
import { lifecycleExtensions } from './extensions.ts';
import { catalog } from '../catalog/catalog.ts';
import { hub } from '../hook/hub.ts';
import { LifecycleHookError } from './lifecycle-hook.error.ts';
import { LifecycleTimeoutError } from './lifecycle-timeout.error.ts';
import { StartAbortedError } from './start-aborted.error.ts';
import { DEFAULT_STOP_TIMEOUT_MS, LifecycleConfig } from '../config/lifecycle.config.ts';
import { typeRecords } from '../pipeline/type-records.ts';
import { checkRecordRules } from '../pipeline/rules.ts';
import { handlerTypes } from '../handler/handler-types.ts';
import { variants } from '../pipeline/variants.ts';
import { metadataKey } from '../registry/metadata-key.ts';
import { injectRecords } from '../di/inject-records.ts';
import { developerTodos } from '../log/developer-todos.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import { MAX_TIMER_MS } from '../constants.ts';
import { backgroundWork } from './background-work.ts';
import { timeLimits } from '../handler/time-limits.ts';

const log = logger.named('leyyo.core.Lifecycle');
const overriderLog = logger.named('leyyo.core.Overrider');

/** The longest timer of Node.js. */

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
  /**
   * Time limit of the whole shutdown (the hub's stop, the drain and shutdown hooks); without it
   * `LIFECYCLE_STOP_TIMEOUT_MS` of the loaded config, 30 seconds by default. Its steps share it
   * (`stop`): one without a time of its own takes at most a hook's time and half of what is left
   * while other steps follow; the last log flush gets what is left, at least a second (or this
   * limit, when it is shorter).
   */
  readonly stopTimeoutMs?: number;
  /**
   * How many reports of hooks run for units loaded while the application runs (`unit.load()`, its
   * retries after a failure) are kept; 200 by default. The reports of the start and the stop are
   * always kept; beyond the limit the oldest unit report goes, counted in `droppedReports` and
   * logged at most once a minute.
   */
  readonly maxUnitReports?: number;
  /** Config loaded at the config stage; the global one by default. */
  readonly config?: ConfigEngine;
  /** Settings loaded at the config stage; the global ones by default. */
  readonly settings?: SettingsEngine;
}

const ALL_STAGES: readonly HookStage[] = [
  'bootstrap',
  'ready',
  'verify',
  'serve',
  'drain',
  'shutdown',
];
const STOP_STAGES: readonly HookStage[] = ['drain', 'shutdown'];
/** The least time the last log flush of a stop gets, even after slow hooks. */
const FLUSH_MIN_MS = 1000;

/**
 * The exit code of a task that was stopped before it ended: what a process ended by `SIGTERM` has
 * (128 + 15), so a Kubernetes `Job` counts it as failed and runs it again.
 */
const TASK_STOPPED = 143;

/** Options of `Lifecycle.stop`. */
export interface StopOptions {
  /**
   * The time the whole shutdown may take, given by the one that owns it: `@leyyo/app-infra` gives
   * its force exit (`INFRA_FORCE_EXIT_AFTER_MS`) less a margin, so the steps share the time the
   * process really has. The shorter of it and `stopTimeoutMs` holds.
   */
  readonly deadlineMs?: number;
}

/**
 * The time of one stop, shared by its steps: the hub's stop, each drain hook, the isolated
 * workers, the deferred work, each shutdown hook and the last log flush. A step without a time of
 * its own (a hook without `timeoutMs`) takes at most a hook's time and half of what is left while
 * other steps follow, so one hung step never takes the time of all the rest (01c-11). A hook's own
 * `timeoutMs` holds, within what is left.
 */
class StopBudget {
  readonly deadline: number;
  private _stepsLeft: number;
  private readonly _stepMs: number;

  constructor(totalMs: number, steps: number, stepMs: number) {
    this.deadline = performance.now() + totalMs;
    this._stepsLeft = steps;
    this._stepMs = stepMs;
  }

  /** What is left of the stop's time. */
  get remainingMs(): number {
    return Math.max(0, this.deadline - performance.now());
  }

  /** The time of the next step: its own `ownMs` within what is left, else its share. */
  next(ownMs?: number): number {
    const remaining = this.remainingMs;
    const isLast = this._stepsLeft <= 1;
    this._stepsLeft = Math.max(0, this._stepsLeft - 1);
    if (ownMs !== undefined) {
      return Math.min(ownMs, remaining);
    }
    return Math.min(this._stepMs, isLast ? remaining : remaining / 2);
  }
}
/** The default of `maxUnitReports`. */
const DEFAULT_MAX_UNIT_REPORTS = 200;
/** How often dropped unit reports are logged at most. */
const DROP_LOG_INTERVAL_MS = 60_000;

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
  private _view: LifecycleLeyyo | undefined;

  /**
   * Members only leyyo packages use.
   * @internal
   */
  get $leyyo(): LifecycleLeyyo {
    this._view ??= {
      track: (promise) => {
        this._track(promise);
      },
      unitTiming: () => this._unitTiming,
      join: (classes) => this._join(classes),
      leave: (classes) => this._leave(classes),
    };
    return this._view;
  }

  private readonly _container: Container;
  private readonly _registry: Registry;
  private readonly _hookTimeoutMs: number;
  private readonly _givenStopTimeoutMs: number | undefined;
  private readonly _config: ConfigEngine;
  private readonly _settings: SettingsEngine;
  /** What removes the extensions attached at start. */
  private _listenerStops: (() => void)[] = [];
  private readonly _reports: HookReport[] = [];
  /**
   * Classes whose bootstrap hooks have started: at a failed start only these, and the classes
   * without bootstrap hooks, run their shutdown hooks, so nothing closes what never opened.
   */
  private readonly _bootstrapped = new Set<AnyClass>();
  /** Reports of units loaded while running: the only ones `maxUnitReports` drops. */
  private readonly _unitReports = new WeakSet<HookReport>();
  private _unitReportCount = 0;
  private readonly _maxUnitReports: number;
  private _droppedReports = 0;
  private _dropLoggedAt: number | undefined;
  private _state: LifecycleState = 'define';
  private _didStart = false;
  /** The first start, shared by `startOnce`. */
  private _starting: Promise<void> | undefined;
  private _stopping: Promise<readonly HookReport[]> | undefined;
  /**
   * Aborted by a `stop` during the start or a task; its reason is the `StartAbortedError`. Made at
   * its first use (`_abortOf`): this object is made while the module loads, where Cloudflare
   * Workers refuse a controller and the application would never start (common-t2221).
   */
  private _abort: AbortController | undefined;
  /** When the cleanup of an aborted start must be over (`performance.now()`). */
  private _abortDeadline: number | undefined;
  /** Loads started before `running`; the start waits for them. */
  private _pending: Promise<unknown>[] = [];

  /**
   * The time limit of the shutdown: the option, else `LIFECYCLE_STOP_TIMEOUT_MS` once the config
   * is loaded (read when it is needed, so a shutdown uses the value of the running config), else
   * the default.
   */
  private get _stopTimeoutMs(): number {
    if (this._givenStopTimeoutMs !== undefined) {
      return this._givenStopTimeoutMs;
    }
    const ms = this._config.isLoaded
      ? this._config.get(LifecycleConfig).stopTimeoutMs
      : DEFAULT_STOP_TIMEOUT_MS;
    return Number.isInteger(ms) && ms >= 1 && ms <= MAX_TIMER_MS ? ms : DEFAULT_STOP_TIMEOUT_MS;
  }

  /** Creates a lifecycle; see `LifecycleOptions`. */
  constructor(options: LifecycleOptions = {}) {
    this._container = options.container ?? globalContainer;
    this._registry = options.registry ?? globalRegistry;
    const hookTimeoutMs = options.hookTimeoutMs ?? 10_000;
    if (!Number.isFinite(hookTimeoutMs) || hookTimeoutMs <= 0 || hookTimeoutMs > MAX_TIMER_MS) {
      throw new DeveloperError(
        'leyyo.core.lifecycle.invalid-timeout',
        `hookTimeoutMs must be a positive number up to ${String(MAX_TIMER_MS)}`,
        {
          timeoutMs: hookTimeoutMs,
          hint: `Every hook without its own timeoutMs waits at most hookTimeoutMs; above ${String(MAX_TIMER_MS)} ms (the longest timer of Node) the timer would fire after 1 ms.`,
          fix: 'Give a positive number of milliseconds: new Lifecycle({ hookTimeoutMs: 10_000 }), or leave it out for 10 seconds.',
        },
      );
    }
    this._hookTimeoutMs = hookTimeoutMs;
    this._givenStopTimeoutMs = options.stopTimeoutMs;
    this._maxUnitReports = Math.max(0, options.maxUnitReports ?? DEFAULT_MAX_UNIT_REPORTS);
    this._config = options.config ?? globalConfig;
    this._settings = options.settings ?? globalSettings;
  }

  /** The current stage. */
  get state(): LifecycleState {
    return this._state;
  }

  /**
   * Results of the hooks called so far, in call order: every hook of the start and the stop, and
   * the last `maxUnitReports` of units loaded while running.
   */
  get reports(): readonly HookReport[] {
    return this._reports;
  }

  /** Reports of units loaded while running that `maxUnitReports` dropped. */
  get droppedReports(): number {
    return this._droppedReports;
  }

  /**
   * Starts the application: resolves the providers, creates the instances that have hooks, runs
   * the bootstrap hooks, locks the registry and the container, runs the ready hooks, waits for the
   * loads they deferred, runs the verify hooks (`@OnVerify`) and the checks of the start, then the
   * serve hooks (`@OnServe`, where servers open their ports). The config is
   * checked first as a whole, the sections of the drivers given a config reference included, so a
   * start that fails on config names every missing key at once. A failed start is logged
   * (`application start failed`) and rethrown; when nothing catches the rejection (an entry point
   * that only awaits it), the process ends with exit code 1 instead of an uncaught trace.
   * @throws {DeveloperError} `leyyo.core.lifecycle.invalid-transition` unless the state is `define`.
   * @throws {ConfigLoadError} with every problem of the config, of every section.
   * @throws {StartCheckError} with the `ConfigLoadError` and the problems the checks of the
   * classes found in the same start, when they found any (common-1721).
   * @throws {BaseError} The first error of the start (a `MultipleError` of providers, a hook error...).
   */
  start(): Promise<void> {
    // With a call scope, the start and its hooks run in an `app` context.
    const starting = runInScope('app', () => this._start());
    this._starting ??= starting;
    return starting;
  }

  /**
   * Starts the application unless it started or is starting: the entry of a function platform
   * calls it on every invocation (its first one is the cold start), and every caller waits for the
   * one start and gets its error. A call after a start that failed ends the process with exit code
   * 1: a platform keeps an environment whose handler only failed, and every later call would get the
   * old error, also when what failed (a database that was away) is back. The platform starts a new
   * environment instead. Where the process can't be ended (an isolate), it gets the old error.
   * @throws {DeveloperError} `leyyo.core.lifecycle.invalid-transition` once the application stops.
   */
  startOnce(): Promise<void> {
    if (this._state === 'running') {
      return Promise.resolve();
    }
    if (this._state === 'failed' && this._starting !== undefined) {
      log.error('a call after a failed start ends the process, for a new one to start');
      processHost.exit(1);
    }
    const isStopping = this._state === 'draining' || this._state === 'shutdown';
    return this._starting !== undefined && !isStopping ? this._starting : this.start();
  }

  private async _start(): Promise<void> {
    const started = performance.now();
    // A start again after a stop is not complete until its own serve stage finishes.
    this._didStart = false;
    const activation = Promise.withResolvers<boolean>();
    if (this._state === 'define') {
      // `LEYYO_LAZY=off` (tests): the lazy classes load now, as if the entry imported them, while
      // units still join the start; otherwise nothing.
      await catalog.$leyyo.loadRecords({ container: this._container, lifecycle: this });
    }
    // A second start fails here, before anything is held: the logger never stays holding.
    this._moveTo('config');
    this._takeSignals();
    try {
      // Lines written while starting wait until the log providers and format are known.
      logger.$leyyo.hold();
      const asked = tasks.requested;
      if (asked?.hasInvalidArgs === true) {
        throw new CommandUsageError(
          asked.name,
          'LEYYO_TASK_ARGS is not a JSON array of texts',
          `Write the arguments of the task as a JSON array: LEYYO_TASK_ARGS='["--dry-run"]'`,
        );
      }
      // The classes of `@Command` become tasks; what the command line asks wrongly, and its help,
      // is answered here, before the config is read or anything opens.
      if (commands.$leyyo.prepare(this._container)) {
        logger.$leyyo.release();
        this._state = 'shutdown';
        shutdownSignals.release(this);
        if (tasks.requested?.shouldExit === true) {
          processHost.exit(0);
        }
        return;
      }
      const isConfigLoaded = this._config.isLoaded;
      // Every section, the drivers' demanded ones too (`.configure(X_CONFIG)`), in one pass before
      // the first driver opens: one start reports every missing key in one `ConfigLoadError`.
      try {
        this._config.$leyyo.loadForStart();
      } catch (e) {
        // The checks of the classes need no config: one start names their problems too.
        const failed = e instanceof ConfigLoadError ? this._withClassChecks(e) : e;
        // A wrong value only the developer fixes goes to .TODO.md on a developer machine too,
        // read from the sources as they are, as the config never loaded (common-1870).
        if (!isolatedWorkerMode.isActive) {
          developerTodos.writeUnloaded(
            failed,
            this._config.$leyyo.peek(CommonConfig)?.isLocal === true,
          );
        }
        throw failed;
      }
      // The developer's to-dos hold the problems of this run only.
      // An isolated worker never clears the file the main thread writes (`isolated`).
      if (developerTodos.isOn && !isolatedWorkerMode.isActive) {
        developerTodos.clear();
      }
      // The settings load before any warning of the start is logged, so `suppress` of
      // `WarningSettings` silences them all, the unmatched settings too; the config warnings are
      // logged also when the settings fail.
      let unmatched: readonly string[] = [];
      try {
        if (!this._settings.isLoaded) {
          this._settings.load();
          unmatched = this._settings.unmatched;
        }
      } finally {
        // The main thread logged the config an isolated worker takes over.
        if (!isConfigLoaded && !isolatedWorkerMode.isActive) {
          this._logConfig();
        }
      }
      this._checkEnvironment();
      for (const fqn of unmatched) {
        developerWarnings.warn(
          'leyyo.core.settings.unmatched',
          `settings ${fqn} matches no @Settings class`,
          {
            fqn,
            hint: 'A settings file holds values by the FQN of a @Settings class; one that names no class is most likely a typo or a class that was renamed, and its values are ignored.',
            fix: `Correct ${fqn} in assets/settings/default.json to the FQN of its @Settings class, or remove the entry.`,
          },
        );
      }
      if (this._config.get(LifecycleConfig).shouldWarmUpTypes) {
        typeRecords.warmUp();
      }
      logger.verify();
      provider.verify();
      logger.$leyyo.release();
      this._moveTo('bootstrap');
      // A lazy entry made before the start names an FQN that a unit must list: a typo fails here,
      // not at the first call that loads it.
      catalog.$leyyo.check();
      for (const extension of lifecycleExtensions.list()) {
        if (extension.bootstrap !== undefined) {
          // An extension that never settles cannot hold the start: it has the time of a hook.
          await this._inTime(() => extension.bootstrap?.(), {
            stage: 'bootstrap',
            target: extension.name,
            member: 'bootstrap',
          });
        }
      }
      // A cycle of inject() reads fails the start, not the first call that creates its classes,
      // also for lazy classes nothing creates now (common-1714); found from the records of
      // `leyyo extract`, without creating anything.
      // A class without an FQN is recorded by its name; a missing records file is said
      // (common-1778).
      const reads = injectRecords.read();
      this._container.$leyyo.checkCycles(
        (cls) => reads.keysOf(cls),
        (owner, target) => reads.whereOf(owner, target),
      );
      // An async provider that never settles cannot hold the start: it has the time of a hook.
      await this._orAborted(() =>
        this._container.init(undefined, { factoryTimeoutMs: this._hookTimeoutMs }),
      );
      // Every class with a hook is eager: a lazy one would miss its hooks.
      const targets = this._targets(ALL_STAGES);
      for (const cls of targets) {
        this._container.get(cls);
      }
      await this._runStage('bootstrap', targets, false, Number.POSITIVE_INFINITY);
      this._attachListeners();
      this._moveTo('lock');
      // Both checks run, so one start names a broken decorator and a missing provider together;
      // when one fails, the start ends here, so the checks that read only the classes run too and
      // name their problems in the same start, as with a config that failed (common-1721).
      const locked = this._runAll([
        () => {
          this._registry.lock();
        },
        () => {
          this._container.lock();
        },
        // What the application needs and nobody attached (`sqls.needs('orders')`), after the
        // bootstrap hooks, which may attach. An isolated worker relays to the main thread's.
        () => {
          if (!isolatedWorkerMode.isActive) {
            sourceNeeds.check();
          }
        },
      ]);
      if (locked.length > 0) {
        this._throwAll([...locked, ...this._runAll(this._classChecks())]);
      }
      const request = tasks.requested;
      if (request !== undefined) {
        // A run of `leyyo run <task>`: the connections are open; nothing serves.
        await this._settlePending();
        await this._runTask(request, started);
        return;
      }
      this._moveTo('ready');
      await this._runStage('ready', targets, false, Number.POSITIVE_INFINITY);
      await this._settlePending();
      // The checks of what the ready hooks and their loads registered: after all of them, before
      // the hub starts and the application runs. A failure stops the start like a ready hook's.
      await this._runStage('verify', targets, false, Number.POSITIVE_INFINITY);
      await this._settlePending();
      // The hub starts last: the connections its transport uses are open by now. An isolated
      // worker has none: the main thread is the instance the hub knows.
      if (!isolatedWorkerMode.isActive) {
        await this._orAborted(() => this._startHub());
      }
      // Every check runs and the start names all they found at once (common-1775).
      this._checkAll([
        // Classes loaded after the lock (ready hooks, deferred loads) are checked before running.
        () => {
          this._registry.check();
        },
        // Symbol.metadata replaced by a library after the classes were decorated splits them.
        () => {
          metadataKey.check();
        },
        // A union whose members cannot be told apart fails the start, not the first call.
        () => {
          variants.check(this._registry);
        },
        // So does a type name of a mounted handler's input or output, or of a DTO field inside
        // them, that no loaded module defines (common-1746); names only, the plans wait for the
        // first call. Before the record rules: the records this walk reads are checked with them.
        () => {
          handlerTypes.check(this._container);
        },
        // So does a tag of a type record whose FQN no loaded module defines (records read by
        // now: a warm-up, the signatures and the DTO records of the mounted handlers).
        () => {
          checkRecordRules();
        },
        // The order of the drain and shutdown hooks, which would first be asked for at the stop.
        () => {
          this._checkStopOrder();
        },
      ]);
      finishSetup();
      // Servers open after the checks. Startup succeeds only after every serve hook finishes.
      await this._runStage(
        'serve',
        targets,
        false,
        Number.POSITIVE_INFINITY,
        false,
        activation.promise,
      );
      // A stop asked while nothing was waited for: the application never counts as running.
      this._abortOf().signal.throwIfAborted();
      this._moveTo('running');
      // A trusted kind no call has (a typo, a renamed kind), once the transports defined theirs.
      propagation.checkKinds((kind) => this._registry.isContext(kind));
      if (isolatedWorkerMode.isActive) {
        // An isolated worker runs one call for the main thread: no signals (the main thread ends
        // it), and what the main thread printed and warned is not repeated for every run.
        log.debug('isolated worker started', {
          durationMs: Math.round(performance.now() - started),
        });
        this._didStart = true;
        activation.resolve(true);
        return;
      }
      // Taken again: app-infra (or the application) may own the signals since its ready hook.
      shutdownSignals.release(this);
      this._takeSignals();
      provider.print();
      if (!permissionCheck.hasHook && !fieldGuard.hasHook) {
        // Only a handler that is not open (`@Public`) needs a security layer: the warning waits
        // for the first one, also one compiled while running (common-1290).
        securityNeeds.whenClosed((handler) => {
          if (!permissionCheck.hasHook && !fieldGuard.hasHook) {
            developerWarnings.warn(
              'leyyo.core.security.none',
              `no security layer, yet ${handler} is not @Public`,
              {
                handler,
                hint: 'Nothing fills permissionCheck and fieldGuard, so permission checks allow and every field is sent: a handler that is not @Public is open to every caller all the same.',
                fix: `For security, attach a security provider of @leyyo/security at startup, e.g. JwtSecurityProvider.create().jwt({ ... }).security({ ... }).attach().\nOpen on purpose: mark ${handler} @Public(), or for an application without security list the key in WarningSettings: { "leyyo.core.WarningSettings": { "suppress": { "leyyo.core.security.none": "<reason>" } } }.`,
              },
            );
          }
        });
      }
      printOverrides();
      log.debug('stereotypes', { counts: stereotypes.report() });
      log.info('application started', { durationMs: Math.round(performance.now() - started) });
      this._didStart = true;
      activation.resolve(true);
    } catch (e) {
      activation.resolve(false);
      if (e instanceof StartAbortedError) {
        await this._endAborted(e, started);
        throw e;
      }
      shutdownSignals.release(this);
      if (e instanceof CommandUsageError) {
        // The caller's mistake, not the application's: its message and the usage on stderr, no
        // log line and no error report; the process ends with the exit code of a usage error.
        logger.$leyyo.release();
        await this._shutdownCreated();
        this._state = 'failed';
        if (tasks.requested?.shouldExit === true) {
          process.stderr.write(`${e.message}\n\n${e.usage}\n`);
          await this._within(logger.flush(), this._flushTimeoutMs(), 'log flush timed out');
          processHost.exit(CommandUsageError.exitCode);
        }
        throw e;
      }
      // The error reporters get the failed start before the shutdown lets their targets go.
      errorReportHook.report({ source: 'start', error: e, status: 500 });
      logger.$leyyo.release();
      await this._shutdownCreated();
      this._state = 'failed';
      if (tasks.requested?.shouldExit === true) {
        log.error('task failed', e, { task: tasks.requested.name });
        // An asynchronous writer still holds the lines; exiting now would lose them. A flush that
        // never ends (a stuck transport) must not keep the task's process alive.
        await this._within(logger.flush(), this._flushTimeoutMs(), 'log flush timed out');
        processHost.exit(1);
      } else {
        // The start failure is a log line of its own, whoever calls `start`; an entry point that
        // only awaits it (`await lifecycle.start()`) ends with exit code 1 instead of a trace.
        log.error('application start failed', e, {
          durationMs: Math.round(performance.now() - started),
        });
        await this._within(logger.flush(), this._flushTimeoutMs(), 'log flush timed out');
        $leyyoExitWhenUncaught(e);
      }
      throw e;
    }
  }

  /**
   * Runs the task of `leyyo run` after the bootstrap stage, then shuts the instances down; the
   * process exits when the CLI started it. `list` prints the tasks instead.
   * @throws {DeveloperError} `leyyo.core.task.unknown` for a name no package defined.
   */
  private async _runTask(request: TaskRequest, started: number): Promise<void> {
    finishSetup();
    if (request.name === 'list') {
      const names = tasks.list();
      const width = Math.max(4, ...names.map((t) => t.name.length));
      process.stdout.write(
        names.length === 0
          ? 'No tasks: none of the loaded packages defines one.\n'
          : `${names.map((t) => `${t.name.padEnd(width)}  ${t.description}`).join('\n')}\n`,
      );
    } else {
      const task = tasks.find(request.name);
      if (task === undefined) {
        throw new DeveloperError('leyyo.core.task.unknown', `Unknown task: ${request.name}`, {
          task: request.name,
          known: tasks.list().map((t) => t.name),
          hint: 'A task is defined by a package the application imports (tasks.define); the name is not one of them.',
          fix: 'Run leyyo run without a task to list the tasks, and check that the application imports the package of the task.',
        });
      }
      log.info('task started', { task: task.name, args: request.args });
      // A context of its own, kind `task`, named by the task: the writers of `createdBy` and the
      // logs see the task, not the stage `lock` of the start (common-1512).
      await runInScope('task', async () => {
        if (callScope()?.kind === 'task') {
          callHandler.set('source', task.name);
        }
        await this._runAbortable((signal) => task.run(request.args, signal), task.name);
      });
      log.info('task finished', {
        task: task.name,
        durationMs: Math.round(performance.now() - started),
      });
    }
    await this._shutdownCreated();
    this._state = 'shutdown';
    shutdownSignals.release(this);
    if (request.shouldExit) {
      await this._within(logger.flush(), this._flushTimeoutMs(), 'log flush timed out');
      processHost.exit(0);
    }
  }

  /** Has the signals of the process stop this lifecycle, unless something else listens to them. */
  private _takeSignals(): void {
    // An isolated worker takes none: the main thread ends it.
    if (!isolatedWorkerMode.isActive) {
      // Without app-infra (or a handler of the application) Node.js would end at SIGTERM at once.
      shutdownSignals.take(this, (signal) => {
        log.info('shutting down', { signal });
      });
    }
  }

  private _abortOf(): AbortController {
    return (this._abort ??= new AbortController());
  }

  /**
   * `work` of the start, given up as soon as a `stop` aborts the start; what it still does is left.
   * @throws {StartAbortedError} when the start is stopped.
   */
  private async _orAborted<T>(work: () => T | Promise<T>): Promise<T> {
    const { signal } = this._abortOf();
    signal.throwIfAborted();
    const aborted = Promise.withResolvers<never>();
    const onAbort = (): void => {
      aborted.reject(signal.reason as StartAbortedError);
    };
    signal.addEventListener('abort', onAbort, { once: true });
    try {
      return await Promise.race([Promise.resolve().then(work), aborted.promise]);
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  }

  /**
   * Runs a task until it ends or a `stop` cuts it. A stop aborts the signal of the task and runs
   * the drain hooks (a scheduler stops its run), then gives the task half of what is left of the
   * stop's time to end by itself; the other half is for the shutdown hooks.
   * @throws {StartAbortedError} when the task did not end in that time.
   */
  private async _runAbortable(
    run: (signal: AbortSignal) => Promise<void>,
    task: string,
  ): Promise<void> {
    const { signal } = this._abortOf();
    signal.throwIfAborted();
    const running = run(signal);
    try {
      await this._orAborted(() => running);
    } catch (e) {
      if (!(e instanceof StartAbortedError)) {
        throw e;
      }
      log.info('stopping the task', { task });
      const targets = this._targets(['drain']).filter((cls) => this._container.isResolved(cls));
      const budget = this._budget(this._cleanupMs() / 2, this._hookCount(targets, ['drain']));
      await this._runStage('drain', targets, true, budget);
      if (await timeLimits.outlasts(running, Math.max(1, this._cleanupMs() / 2))) {
        throw e;
      }
      await running;
    }
  }

  /** Aborts the start or the task on its way, and waits until what it opened is closed. */
  private async _stopStart(totalMs: number): Promise<readonly HookReport[]> {
    const before = new Set(this._reports);
    this._abortDeadline = performance.now() + totalMs;
    this._abortOf().abort(new StartAbortedError({ stage: this._state }));
    // Its error belongs to the caller of `start`.
    await this._starting?.catch(() => undefined);
    return this._reports.filter((r) => !before.has(r) && STOP_STAGES.includes(r.stage));
  }

  /** The end of a start or a task that was stopped: no failure, so no error line and no report. */
  private async _endAborted(error: StartAbortedError, started: number): Promise<void> {
    const request = tasks.requested;
    logger.$leyyo.release();
    const before = new Set(this._reports);
    await this._shutdownCreated();
    this._state = 'failed';
    shutdownSignals.release(this);
    log.info(request === undefined ? 'application start stopped' : 'task stopped before its end', {
      ...error.params,
      ...(request === undefined ? {} : { task: request.name }),
      durationMs: Math.round(performance.now() - started),
    });
    await this._within(logger.flush(), this._flushTimeoutMs(), 'log flush timed out');
    if (request?.shouldExit === true) {
      processHost.exit(TASK_STOPPED);
    } else if (request === undefined) {
      const isFailed = this._reports.some((r) => !before.has(r) && r.error !== undefined);
      // The stop was asked for: an entry point that only awaits the start does not fail with it.
      $leyyoExitWhenUncaught(error, {}, isFailed ? 1 : 0);
    }
  }

  /** The time the cleanup of a start may take: what an aborted start has left, else a stop's. */
  private _cleanupMs(): number {
    return this._abortDeadline === undefined
      ? this._stopTimeoutMs
      : Math.max(1, this._abortDeadline - performance.now());
  }

  /**
   * Runs a load that belongs to the setup, e.g. `lifecycle.defer(() => import('./reports.ts'))`
   * in a hook that does not wait for it. Started before `running`, the start waits for it and
   * fails with its error, so a broken module stops the start instead of failing later. Started
   * later, it just runs. A load that nobody waits for is never seen by the start.
   */
  defer<T>(load: () => Promise<T>): Promise<T> {
    const promise = load();
    this._track(promise);
    return promise;
  }

  /**
   * Makes the start wait for a promise when it is started before `running` (`defer`,
   * `Unit.load`); later it is ignored.
   * @internal
   */
  private _track(promise: Promise<unknown>): void {
    if (this._isStarting) {
      // The start reads the error; this copy keeps an unwaited failure from being unhandled.
      promise.catch(() => undefined);
      this._pending.push(promise);
    }
  }

  private get _isStarting(): boolean {
    return ['define', 'config', 'bootstrap', 'lock', 'ready'].includes(this._state);
  }

  /**
   * Waits for the tracked loads, also those started while waiting, each round within the time of a
   * hook; throws the first error.
   * @throws {LifecycleTimeoutError} when a round of loads does not settle within `hookTimeoutMs`.
   */
  private async _settlePending(): Promise<void> {
    while (this._pending.length > 0) {
      const batch = this._pending;
      this._pending = [];
      const results = await this._inTime(() => Promise.allSettled(batch), {
        stage: this._state,
        target: 'lifecycle',
        member: 'defer',
      });
      const failed = results.find((r) => r.status === 'rejected');
      if (failed !== undefined) {
        throw failed.reason;
      }
    }
  }

  /**
   * Shuts the application down: runs the drain hooks, terminates the isolated workers still
   * alive (`isolated.terminateAll`), waits for the deferred work still pending
   * (`backgroundWork.pending`, within a hook's time; what is left is logged), then runs the
   * shutdown hooks, both in reverse dependency
   * order, within `stopTimeoutMs` in total (or the shorter `deadlineMs` of the caller). A step
   * without a time of its own takes at most a hook's time and half of what is left while other
   * steps follow, so a hung hook ends with its share and the rest still run. Calling it again
   * returns the same result.
   *
   * During the start it stops the start: the hook that runs is aborted and left, the instances
   * created so far are shut down, and `start` rejects with a `StartAbortedError`. The same for a
   * task of `leyyo run`, which first gets half of the time to end by itself.
   * @returns The reports of this shutdown.
   * @throws {DeveloperError} `leyyo.core.lifecycle.invalid-transition` before the start and after a
   * start that failed,
   * `leyyo.core.lifecycle.invalid-timeout` for a `deadlineMs` that is not a positive number up to
   * the longest timer of Node.
   */
  stop(options: StopOptions = {}): Promise<readonly HookReport[]> {
    const { deadlineMs } = options;
    if (
      deadlineMs !== undefined &&
      (!Number.isFinite(deadlineMs) || deadlineMs <= 0 || deadlineMs > MAX_TIMER_MS)
    ) {
      return Promise.reject(
        new DeveloperError(
          'leyyo.core.lifecycle.invalid-timeout',
          `deadlineMs of stop must be a positive number up to ${String(MAX_TIMER_MS)}`,
          {
            timeoutMs: deadlineMs,
            hint: 'The stop shares this time among its steps, so only a positive finite time can be met.',
            fix: 'Give the time the process has left in milliseconds: lifecycle.stop({ deadlineMs: forceExitAfterMs - 500 }), or leave it out for LIFECYCLE_STOP_TIMEOUT_MS.',
          },
        ),
      );
    }
    if (this._stopping === undefined) {
      if (this._isStarting && this._state !== 'define') {
        const totalMs = Math.min(deadlineMs ?? Number.POSITIVE_INFINITY, this._stopTimeoutMs);
        this._stopping = this._stopStart(totalMs);
        return this._stopping;
      }
      if (!NEXT[this._state].includes('draining')) {
        return Promise.reject(
          new DeveloperError(
            'leyyo.core.lifecycle.invalid-transition',
            `Lifecycle cannot move from ${this._state} to draining`,
            {
              from: this._state,
              to: 'draining',
              hint: 'The lifecycle stops only an application that started or is starting, and once.',
              fix: 'Call lifecycle.start() before lifecycle.stop(); a stop called again returns the first result.',
            },
          ),
        );
      }
      const totalMs = Math.min(deadlineMs ?? Number.POSITIVE_INFINITY, this._stopTimeoutMs);
      this._stopping = runInScope('app', () => this._stop(totalMs));
    }
    return this._stopping;
  }

  /**
   * When a unit loaded now joins the lifecycle: `later` before the start (the start covers it),
   * `now` while the application is ready or running, `never` during a start or after a stop.
   * @internal
   */
  private get _unitTiming(): 'later' | 'now' | 'never' {
    switch (this._state) {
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
   * The error of a start whose config failed, with the problems the checks of the classes find
   * in the same start (common-1721): the config alone when they find none, else a
   * `StartCheckError` of both. Only checks that read the classes, never the config or an
   * instance, run here; each still runs at its own place of a start that gets there.
   * @internal
   */
  private _withClassChecks(configError: ConfigLoadError): BaseError {
    let accessors: readonly DeveloperError[] = [];
    const found = this._runAll([
      () => {
        catalog.$leyyo.check();
      },
      () => {
        this._registry.check();
      },
      ...this._classChecks(),
      () => {
        // The accessors without a provider that the lock would refuse, every one (nvl-1016). It walks
        // the classes, so a mistake in one ends it with the error of the checks above.
        accessors = this._container.$leyyo.missingAccessors();
      },
    ]);
    found.push(...accessors);
    return found.length === 0 ? configError : this._report([configError, ...found]);
  }

  /**
   * The checks that read only the classes after the registry's (no config, no instance, no mounted
   * handler), for a start that ends before it reaches them: a failed config or a failed lock.
   */
  private _classChecks(): (() => void)[] {
    return [
      () => {
        metadataKey.check();
      },
      () => {
        variants.check(this._registry);
      },
      () => {
        checkRecordRules();
      },
    ];
  }

  /**
   * Runs every check: none found a problem, it returns; one, its error is thrown as it is; more, one
   * `StartCheckError` of all of them (common-1775).
   * @throws {BaseError} The one error, or a `StartCheckError`.
   */
  private _checkAll(checks: readonly (() => void)[]): void {
    this._throwAll(this._runAll(checks));
  }

  /**
   * Throws what checks found: nothing, it returns; one, its error as it is; more, one
   * `StartCheckError` of all of them.
   * @throws {BaseError} The one error, or a `StartCheckError`.
   */
  private _throwAll(found: readonly unknown[]): void {
    if (found.length === 1) {
      throw found[0];
    }
    if (found.length > 1) {
      throw this._report(found);
    }
  }

  /**
   * The errors the checks threw, in their order, each once: two checks that meet the same problem
   * (the registry's lock and the container's, through the class it links) throw the same error.
   */
  private _runAll(checks: readonly (() => void)[]): unknown[] {
    const found: unknown[] = [];
    for (const check of checks) {
      try {
        check();
      } catch (e) {
        if (!found.includes(e)) {
          found.push(e);
        }
      }
    }
    return found;
  }

  /** One error for the problems one start found. */
  private _report(items: readonly unknown[]): StartCheckError {
    return StartCheckError.of(items, {
      count: items.length,
      hint: 'One start ran every check it could, so each item is a problem of its own, in the order the checks ran.',
      fix: 'Fix each item; the next start names those left.',
    });
  }

  /**
   * Brings the classes of a unit loaded while the application runs into the lifecycle: creates
   * those with hooks and runs their bootstrap, ready, verify and serve hooks, in dependency order.
   * @throws {BaseError} The first hook error.
   * @internal
   */
  private async _join(classes: readonly AnyClass[]): Promise<void> {
    const targets = this._withHooks(classes, ALL_STAGES);
    for (const cls of targets) {
      this._container.get(cls);
    }
    await this._runStage('bootstrap', targets, false, Number.POSITIVE_INFINITY, true);
    await this._runStage('ready', targets, false, Number.POSITIVE_INFINITY, true);
    await this._runStage('verify', targets, false, Number.POSITIVE_INFINITY, true);
    const activation = Promise.withResolvers<boolean>();
    try {
      await this._runStage(
        'serve',
        targets,
        false,
        Number.POSITIVE_INFINITY,
        true,
        activation.promise,
      );
      activation.resolve(true);
    } catch (error) {
      activation.resolve(false);
      throw error;
    }
  }

  /**
   * Runs the shutdown hooks of the created classes of a unit that failed to load; never throws.
   * @internal
   */
  private async _leave(classes: readonly AnyClass[]): Promise<void> {
    const targets = this._withHooks(classes, STOP_STAGES).filter((cls) =>
      this._container.isResolved(cls),
    );
    await this._runStage(
      'shutdown',
      targets,
      true,
      this._budget(this._stopTimeoutMs, this._hookCount(targets, ['shutdown'])),
      true,
    ).catch(() => undefined);
  }

  /** Back to `define` with no reports. Only for tests. */
  $testReset(): void {
    shutdownSignals.release(this);
    this._state = 'define';
    this._didStart = false;
    this._reports.length = 0;
    this._unitReportCount = 0;
    this._droppedReports = 0;
    this._dropLoggedAt = undefined;
    this._stopping = undefined;
    this._starting = undefined;
    this._abort = undefined;
    this._abortDeadline = undefined;
  }

  private async _stop(totalMs: number): Promise<readonly HookReport[]> {
    // Unit reports dropped meanwhile would shift an index: the stop's reports are the new ones.
    const before = new Set(this._reports);
    shutdownSignals.release(this);
    this._moveTo('draining');
    const targets = this._targets(STOP_STAGES).filter((cls) => this._container.isResolved(cls));
    // The time covers the hub too: a channel or consumer that never stops cannot hold it. The
    // steps: the hub, the hooks, the isolated workers, the deferred work and the log flush.
    const budget = this._budget(totalMs, 4 + this._hookCount(targets, STOP_STAGES));
    await this._within(hub.stop(), budget.next(), 'hub stop timed out');
    log.debug('stop step done', { step: 'hub' });
    await this._runStage('drain', targets, true, budget);
    // The isolated workers still alive (a call the drain did not wait for) end with the drain:
    // the shutdown hooks close what their calls would use.
    await this._within(isolated.terminateAll(), budget.next(), 'isolated workers not terminated');
    log.debug('stop step done', { step: 'isolated-workers' });
    await this._settleBackgroundWork(budget.next());
    log.debug('stop step done', { step: 'background-work', pending: backgroundWork.pending });
    this._detachListeners();
    // The shutdown hooks see their own stage, as the bootstrap and ready hooks see theirs.
    this._moveTo('shutdown');
    await this._runStage('shutdown', targets, true, budget);
    const reports = this._reports.filter((r) => !before.has(r));
    const stopped = {
      hooks: reports.length,
      failed: reports.filter((r) => r.error !== undefined).length,
    };
    if (isolatedWorkerMode.isActive) {
      log.debug('isolated worker stopped', stopped);
    } else {
      log.info('application stopped', stopped);
    }
    // The last step: asynchronous providers write what they still hold, within what is left of the
    // deadline, but never less than a second (or the whole stop time, when it is shorter), so the
    // last lines get a chance even after slow hooks.
    await this._within(
      logger.flush(),
      Math.max(budget.next(), Math.min(FLUSH_MIN_MS, totalMs)),
      'log flush timed out',
    );
    return reports;
  }

  /**
   * Waits for the deferred work still pending (`backgroundWork.pending`: audit writes, warnings
   * loaded lazily) before the shutdown hooks close what it uses, within `timeoutMs` (its share of
   * the stop); what is still pending then is logged in one line and the stop goes on. Nothing waits
   * when no work is pending.
   */
  private async _settleBackgroundWork(timeoutMs: number): Promise<void> {
    if (backgroundWork.pending === 0) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, timeoutMs);
      // Node keeps the process alive for a pending timer; browsers have no unref.
      (timer as { unref?: () => void } | undefined)?.unref?.();
    });
    try {
      await Promise.race([backgroundWork.settle(), timeout]);
    } finally {
      clearTimeout(timer);
    }
    const pending = backgroundWork.pending;
    if (pending > 0) {
      log.warn('deferred work still pending at stop', {
        pending,
        timeoutMs: Math.round(timeoutMs),
      });
    }
  }

  /**
   * Starts the hub within a hook's time. The hub is not needed to serve: a transport that does
   * not answer must not keep the application from starting, so after the time it is logged and
   * the start goes on while the hub keeps starting in the background (its channels and topics are
   * tried again there). A failure before the time (a signing key that is too short) stops the
   * start.
   */
  private async _startHub(): Promise<void> {
    const timeoutMs = this._hookTimeoutMs;
    const starting = hub.start();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => {
        resolve('timeout');
      }, timeoutMs);
      // Node keeps the process alive for a pending timer; browsers have no unref.
      (timer as { unref?: () => void } | undefined)?.unref?.();
    });
    try {
      const result = await Promise.race([starting.then(() => 'done' as const), timeout]);
      if (result === 'timeout') {
        log.warn('hub start timed out; it goes on in the background', {
          timeoutMs: Math.round(timeoutMs),
        });
        starting.catch((e: unknown) => {
          log.error('hub start failed', e);
        });
      }
    } finally {
      clearTimeout(timer);
    }
  }

  /** The time of the last log flush before a task's process ends: the stop time, a second at least. */
  private _flushTimeoutMs(): number {
    return Math.max(this._stopTimeoutMs, FLUSH_MIN_MS);
  }

  /**
   * Waits for a step of the stop at most `timeoutMs`; when it takes longer, logs `timeoutMessage`
   * and goes on. Never throws: a failure of the step is logged as well.
   */
  private async _within(
    work: Promise<void>,
    timeoutMs: number,
    timeoutMessage: string,
  ): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(
        () => {
          resolve('timeout');
        },
        Math.max(0, timeoutMs),
      );
      // Node keeps the process alive for a pending timer; browsers have no unref.
      (timer as { unref?: () => void } | undefined)?.unref?.();
    });
    try {
      const result = await Promise.race([work.then(() => 'done' as const), timeout]);
      if (result === 'timeout') {
        log.warn(timeoutMessage, { timeoutMs: Math.round(timeoutMs) });
      }
    } catch (e) {
      log.error('lifecycle stop step failed', e, { step: timeoutMessage });
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * `work` within the time of a hook (`hookTimeoutMs`), for the waits of the start that are no
   * hooks: the bootstrap of an extension, the loads of `defer` and `Unit.load`.
   * @throws {LifecycleTimeoutError} when it does not settle in time.
   */
  private async _inTime<T>(
    work: () => T | Promise<T>,
    where: { readonly stage: string; readonly target: string; readonly member: string },
  ): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = performance.now();
    let deadline = started + this._hookTimeoutMs;
    let fail: (error: LifecycleTimeoutError) => void = () => undefined;
    const arm = (): void => {
      clearTimeout(timer);
      timer = setTimeout(
        () => {
          fail(new LifecycleTimeoutError({ ...where, timeoutMs: Math.round(deadline - started) }));
        },
        Math.min(deadline - performance.now(), MAX_TIMER_MS),
      );
      // Node keeps the process alive for a pending timer; browsers have no unref.
      (timer as { unref?: () => void } | undefined)?.unref?.();
    };
    const timeout = new Promise<never>((_resolve, reject) => {
      fail = reject;
      arm();
    });
    // Work that waits on purpose (an extension that opens a connection) extends it.
    const clock = {
      extend: (ms: number): void => {
        const wanted = performance.now() + ms;
        if (wanted > deadline) {
          deadline = wanted;
          arm();
        }
      },
    };
    try {
      return await this._orAborted(() =>
        Promise.race([Promise.resolve().then(() => hookTime.run(clock, work)), timeout]),
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * A pod states its environment: in Kubernetes (`KUBERNETES_SERVICE_HOST`) without `DEPLOY_ENV`
   * and `NODE_ENV` the start fails, since the default `development` is meant for a developer's
   * machine: its labels (logs, metrics, traces) would read `development`. Decisions do not depend on
   * it: they read `deployment.environment`, which counts an unstated environment as production.
   * @throws {DeveloperError} `leyyo.core.environment.unset`.
   */
  private _checkEnvironment(): void {
    // Both keys, each with the other as its alias: neither given leaves both at their default.
    const given = this._config
      .report()
      .some((r) => (r.key === 'DEPLOY_ENV' || r.key === 'NODE_ENV') && r.status !== 'default');
    if (given) {
      return;
    }
    if (this._config.get(CommonConfig).kubernetesServiceHost === undefined) {
      if (deployment.isStated) {
        // The process states it, outside the sources of this config (a test).
        return;
      }
      log.warn('DEPLOY_ENV is not set: the security checks act as in production', {
        hint: 'Until the environment is stated (deployment.environment) it is production for every decision: routes without security stay closed, the metrics, the API document and GraphQL introspection need their tokens, the hub and the scheduler need a key for their commands, no schema is made at start and the seeds are those of production.',
        fix: 'Set DEPLOY_ENV=development on a developer machine (npm run dev of leyyo new sets it), or the environment of the deployment.',
      });
      return;
    }
    throw new DeveloperError(
      'leyyo.core.environment.unset',
      'A pod needs DEPLOY_ENV (or NODE_ENV); neither is set',
      {
        hint: 'Outside Kubernetes the environment falls back to development, for a developer machine; a pod would run as development without saying so.',
        fix: 'Set DEPLOY_ENV in the deployment (env or ConfigMap): production, staging, test or development.',
      },
    );
  }

  /** Logs the warnings and a summary of the config report once, after the load. */
  private _logConfig(): void {
    for (const warning of this._config.$leyyo.warnings()) {
      emitConfigWarning(warning);
    }
    const counts: Record<string, number> = {};
    for (const line of this._config.report()) {
      counts[line.status] = (counts[line.status] ?? 0) + 1;
    }
    log.info('config loaded', counts);
  }

  /**
   * Attaches the extensions of packages (`lifecycleExtensions`, e.g. the `@OnLocalEvent` listeners
   * of `@leyyo/app-events`), after the bootstrap hooks, so the ready hooks (a hub that starts)
   * find them attached.
   */
  private _attachListeners(): void {
    // A unit loaded later gets the checks of the start before its classes serve (common-1746,
    // common-1525): the decorators of the classes it linked, `Symbol.metadata`, the unions, the
    // types of its handlers and the type records, gathered as at the start.
    this._listenerStops.push(
      catalog.onLoaded(({ classes }) => {
        this._checkAll([
          () => {
            this._registry.check();
          },
          () => {
            metadataKey.check();
          },
          () => {
            variants.check(this._registry);
          },
          () => {
            handlerTypes.checkClasses(classes);
          },
          () => {
            checkRecordRules();
          },
        ]);
      }),
    );
    // A class defined after the start outside a unit (a plain `import()`) never gets those checks:
    // a warning, once per class (common-1525); a class made at runtime on purpose suppresses it.
    this._listenerStops.push(
      this._registry.$leyyo.onLateLink((cls) => {
        if (catalog.$leyyo.isImporting) {
          return;
        }
        developerWarnings.warn(
          'leyyo.core.class.late.linked',
          `${cls.name} was defined after the start outside a unit; the checks of the start never see it`,
          {
            class: cls.name,
            hint: 'The start checks every class it knows (decorators, unions, handler types, security); a unit loaded later gets the same checks before its classes serve. A class whose module a plain import() evaluates after the start gets none of them.',
            fix: `Import the module of ${cls.name} before lifecycle.start(), or load it through a unit: defineUnit('app.reports.ReportsUnit', { entries: { 'app.reports.${cls.name}': () => import('./report.ts') } }) and catalog.resolve(...). A class made at runtime on purpose: @Suppress('leyyo.core.class.late.linked', '<why>').`,
          },
          { cls },
        );
      }),
    );
    for (const extension of lifecycleExtensions.list()) {
      this._listenerStops.push(extension.attach(this._container));
    }
  }

  /**
   * Removes the listeners of `_attachListeners`, after the drain hooks. A detach that throws is
   * logged and the others still run, so the stop and the shutdown hooks go on.
   */
  private _detachListeners(): void {
    for (const stop of this._listenerStops.splice(0)) {
      try {
        stop();
      } catch (e) {
        log.error('listener detach failed', e);
      }
    }
  }

  /** After a failed start: shuts down the instances created so far, never throws. */
  private async _shutdownCreated(): Promise<void> {
    this._detachListeners();
    // A class whose bootstrap hooks never started opened nothing: it is not closed.
    const targets = this._targets(STOP_STAGES).filter(
      (cls) =>
        this._container.isResolved(cls) &&
        (hooksOf(cls, 'bootstrap').length === 0 || this._bootstrapped.has(cls)),
    );
    const budget = this._budget(this._cleanupMs(), 3 + this._hookCount(targets, ['shutdown']));
    await this._within(hub.stop(), budget.next(), 'hub stop timed out');
    // As in a stop: what still runs ends before the hooks close what it uses.
    await this._within(isolated.terminateAll(), budget.next(), 'isolated workers not terminated');
    await this._settleBackgroundWork(budget.next());
    await this._runStage('shutdown', targets, true, budget).catch(() => undefined);
  }

  private _moveTo(next: LifecycleState): void {
    if (!NEXT[this._state].includes(next)) {
      throw new DeveloperError(
        'leyyo.core.lifecycle.invalid-transition',
        `Lifecycle cannot move from ${this._state} to ${next}`,
        {
          from: this._state,
          to: next,
          hint: 'The stages run once, in order (define, config, bootstrap, lock, ready, running, draining, shutdown).',
          fix: 'Call lifecycle.start() once, on a lifecycle that has not started; to start again, create a new lifecycle (a new process).',
        },
      );
    }
    this._state = next;
    if (callScope()?.kind === 'app') {
      appCall.set('stage', next);
      callHandler.set('source', next);
    }
  }

  /** The given classes that the container sees and that have hooks of the stages, in order. */
  private _withHooks(classes: readonly AnyClass[], stages: readonly HookStage[]): AnyClass[] {
    const known = new Set(this._targets(stages));
    return this._container.order(classes.filter((cls) => known.has(resolveForward(cls))));
  }

  /** Classes with hooks of the stages, in dependency order. */
  private _targets(stages: readonly HookStage[]): AnyClass[] {
    const classes = new Set(stages.flatMap((stage) => this._container.classesBy(hookDefOf(stage))));
    return this._container.order([...classes]);
  }

  /** The time of a stop of `totalMs` shared by `steps` steps; see `StopBudget`. */
  private _budget(totalMs: number, steps: number): StopBudget {
    return new StopBudget(totalMs, steps, this._hookTimeoutMs);
  }

  /** How many hooks of the stages the classes have. */
  private _hookCount(classes: readonly AnyClass[], stages: readonly HookStage[]): number {
    return classes.reduce(
      (sum, cls) => sum + stages.reduce((n, stage) => n + hooksOf(cls, stage).length, 0),
      0,
    );
  }

  /**
   * The classes with hooks of a stage in the order the hooks run, and the constraints it follows.
   * Hooks of a stop whose constraints form a cycle run in the reverse order of the start, so the
   * connections are closed all the same; the start refuses such a cycle (`_checkStopOrder`).
   * With `isCheck` it only checks the order: a cycle of the stop is thrown too.
   * @throws {BaseError} for a cycle in the hooks of a start, or of a check.
   */
  private _ordered(
    stage: HookStage,
    ordered: readonly AnyClass[],
    isStopping: boolean,
    isCheck = false,
  ): { readonly sorted: AnyClass[]; readonly constraints: readonly OrderConstraint<AnyClass>[] } {
    const withHooks = ordered.filter((cls) => hooksOf(cls, stage).length > 0);
    const base = isStopping ? [...withHooks].reverse() : withHooks;
    const constraints: OrderConstraint<AnyClass>[] = base.flatMap((cls) =>
      hooksOf(cls, stage).flatMap((hook) => {
        const source = `@${stage} ${keyLabel(cls)}.${hook.member}`;
        const other = (ref: KeyRef): AnyClass => resolveForward(resolveKey(ref)) as AnyClass;
        return [
          ...(hook.options.after ?? []).map((ref) => ({ before: other(ref), after: cls, source })),
          ...(hook.options.before ?? []).map((ref) => ({ before: cls, after: other(ref), source })),
        ];
      }),
    );
    try {
      return { sorted: stableTopologicalSort(base, constraints), constraints };
    } catch (e) {
      if (!isStopping || isCheck) {
        throw e;
      }
      log.error('the hooks of the stop have no order; they run without after and before', e, {
        stage,
      });
      return { sorted: base, constraints: [] };
    }
  }

  /** Orders the hooks of the stop as the stop does, so a cycle stops the start, not the stop. */
  private _checkStopOrder(): void {
    const targets = this._targets(STOP_STAGES);
    for (const stage of STOP_STAGES) {
      this._ordered(stage, targets, true, true);
    }
  }

  private async _runStage(
    stage: HookStage,
    ordered: readonly AnyClass[],
    isStopping: boolean,
    deadline: number | StopBudget,
    isUnit = false,
    activationOutcome?: Promise<boolean>,
  ): Promise<void> {
    const { sorted, constraints } = this._ordered(stage, ordered, isStopping);
    if (
      !isStopping &&
      sorted.some((cls) => hooksOf(cls, stage).some((h) => h.options.concurrent))
    ) {
      await this._runWaves(stage, sorted, constraints, deadline, isUnit, activationOutcome);
      return;
    }
    for (const cls of sorted) {
      if (stage === 'bootstrap') {
        this._bootstrapped.add(cls);
      }
      for (const hook of hooksOf(cls, stage)) {
        const timeoutMs =
          deadline instanceof StopBudget
            ? deadline.next(hook.options.timeoutMs)
            : Math.max(
                0,
                Math.min(
                  hook.options.timeoutMs ?? this._hookTimeoutMs,
                  deadline - performance.now(),
                ),
              );
        const report = await this._invoke(stage, cls, hook.member, timeoutMs, activationOutcome);
        this._addReport(report, isUnit);
        if (report.error !== undefined) {
          if (!isStopping) {
            // Thrown to the caller of `start`, which handles (and logs) it.
            throw report.error;
          }
          // Stopping goes on after a failed hook, so its error is logged here.
          log.error('lifecycle hook failed', report.error, {
            stage: report.stage,
            target: report.target,
            member: report.member,
          });
        } else if (isStopping) {
          // Each step of a stop (a consumer leaving, a worker stopping, a connection closing) is
          // one line at debug, so a slow or stuck stop shows where it was (common-1495).
          log.debug('stop step done', {
            stage: report.stage,
            target: report.target,
            member: report.member,
            durationMs: report.durationMs,
          });
        }
      }
    }
  }

  /**
   * Runs the hooks of a start stage in waves (common-227): the concurrent hooks next to each other
   * in the order, none depending on another of its wave, run together; any other hook runs alone
   * between the waves. A wave waits for all its hooks; a hook that failed fails the start with the
   * first error in the order, after the others of its wave ended.
   */
  private async _runWaves(
    stage: HookStage,
    sorted: readonly AnyClass[],
    constraints: readonly OrderConstraint<AnyClass>[],
    deadline: number | StopBudget,
    isUnit: boolean,
    activationOutcome: Promise<boolean> | undefined,
  ): Promise<void> {
    const reach = this._reachOf(constraints);
    let wave: { readonly cls: AnyClass; readonly hook: HookEntry }[] = [];
    const flush = async (): Promise<void> => {
      const running = wave;
      wave = [];
      const reports = await Promise.all(
        running.map(({ cls, hook }) => {
          if (stage === 'bootstrap') {
            this._bootstrapped.add(cls);
          }
          const timeoutMs = this._startTimeoutOf(hook, deadline);
          return this._invoke(stage, cls, hook.member, timeoutMs, activationOutcome);
        }),
      );
      for (const report of reports) {
        this._addReport(report, isUnit);
      }
      const failed = reports.find((r) => r.error !== undefined);
      if (failed?.error !== undefined) {
        // Thrown to the caller of `start`, which handles (and logs) it.
        throw failed.error;
      }
    };
    for (const cls of sorted) {
      for (const hook of hooksOf(cls, stage)) {
        const isFree =
          hook.options.concurrent === true &&
          wave.every((w) => w.cls !== cls && !reach(cls, w.cls) && !reach(w.cls, cls));
        if (!isFree) {
          await flush();
        }
        wave.push({ cls, hook });
        if (hook.options.concurrent !== true) {
          await flush();
        }
      }
    }
    await flush();
  }

  /** The time of a hook of a start stage: its own limit, never past the stage's deadline. */
  private _startTimeoutOf(hook: HookEntry, deadline: number | StopBudget): number {
    return deadline instanceof StopBudget
      ? deadline.next(hook.options.timeoutMs)
      : Math.max(
          0,
          Math.min(hook.options.timeoutMs ?? this._hookTimeoutMs, deadline - performance.now()),
        );
  }

  /**
   * Whether a class depends on another, directly or through others: through the container (what
   * it injects) or through the `after` / `before` of the stage's hooks. Memoized per stage.
   */
  private _reachOf(
    constraints: readonly OrderConstraint<AnyClass>[],
  ): (from: AnyClass, to: AnyClass) => boolean {
    const edges = new Map<unknown, Set<unknown>>();
    const add = (from: unknown, to: unknown): void => {
      const set = edges.get(from) ?? new Set();
      set.add(to);
      edges.set(from, set);
    };
    for (const c of constraints) {
      add(c.after, c.before);
    }
    const memo = new Map<unknown, Set<unknown>>();
    const closure = (from: unknown): Set<unknown> => {
      const known = memo.get(from);
      if (known !== undefined) {
        return known;
      }
      const seen = new Set<unknown>();
      memo.set(from, seen);
      const queue: unknown[] = [from];
      for (let key = queue.shift(); key !== undefined; key = queue.shift()) {
        const next = [
          ...(edges.get(key) ?? []),
          ...this._container.$leyyo.dependenciesOf(key as AnyClass),
        ];
        for (const dep of next) {
          if (!seen.has(dep)) {
            seen.add(dep);
            queue.push(dep);
          }
        }
      }
      return seen;
    };
    return (from, to) => closure(from).has(to);
  }

  /**
   * Keeps a report. Unit reports are kept up to `maxUnitReports`: a unit that keeps failing to load
   * must not grow the list for the whole life of the process; the oldest goes, counted and logged.
   */
  private _addReport(report: HookReport, isUnit: boolean): void {
    this._reports.push(report);
    if (!isUnit) {
      return;
    }
    this._unitReports.add(report);
    this._unitReportCount += 1;
    if (this._unitReportCount <= this._maxUnitReports) {
      return;
    }
    const oldest = this._reports.findIndex((r) => this._unitReports.has(r));
    this._reports.splice(oldest, 1);
    this._unitReportCount -= 1;
    this._droppedReports += 1;
    const now = Date.now();
    if (this._dropLoggedAt === undefined || now - this._dropLoggedAt >= DROP_LOG_INTERVAL_MS) {
      this._dropLoggedAt = now;
      log.warn('lifecycle unit reports dropped', {
        dropped: this._droppedReports,
        kept: this._maxUnitReports,
      });
    }
  }

  private async _invoke(
    stage: HookStage,
    cls: AnyClass,
    member: string,
    timeoutMs: number,
    activationOutcome?: Promise<boolean>,
  ): Promise<HookReport> {
    const target = keyLabel(cls);
    const started = performance.now();
    const params = { stage, target, member };
    let error: BaseError | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A stop aborts the hooks of the start, never its own.
    const stopped = STOP_STAGES.includes(stage) ? undefined : this._abortOf().signal;
    let onStop = (): void => undefined;
    try {
      stopped?.throwIfAborted();
      const instance = this._container.get(cls) as Record<string, unknown>;
      const method = instance[member];
      if (typeof method !== 'function') {
        throw new DeveloperError(
          'leyyo.core.lifecycle.invalid-hook',
          `${target}.${member} is not a method`,
          {
            ...params,
            hint: 'A lifecycle hook is called on the instance; its member was replaced by a value that is not a function.',
            fix: `Keep ${member} a method of ${target}: no field or constructor assignment with the same name.`,
          },
        );
      }
      if (timeoutMs < 1) {
        // The stage's deadline has passed: the hook is not called at all, rather than called
        // with no time and left running behind the stage.
        throw new LifecycleTimeoutError({ ...params, timeoutMs: 0, isSkipped: true });
      }
      const controller = new AbortController();
      let deadline = performance.now() + timeoutMs;
      let fail: (error: BaseError) => void = () => undefined;
      const arm = (): void => {
        clearTimeout(timer);
        timer = setTimeout(
          () => {
            const limitMs = Math.round(deadline - started);
            const error = new LifecycleTimeoutError({ ...params, timeoutMs: limitMs });
            controller.abort(error);
            fail(error);
          },
          Math.min(deadline - performance.now(), MAX_TIMER_MS),
        );
        // Node keeps the process alive for a pending timer; browsers have no unref.
        (timer as { unref?: () => void } | undefined)?.unref?.();
      };
      const timeout = new Promise<never>((_resolve, reject) => {
        fail = reject;
        arm();
      });
      onStop = (): void => {
        const reason = stopped?.reason as StartAbortedError;
        controller.abort(reason);
        fail(reason);
      };
      stopped?.addEventListener('abort', onStop, { once: true });
      // Work that waits on purpose inside the hook (the start tries of a connection) extends it.
      const clock = {
        extend: (ms: number): void => {
          const wanted = performance.now() + ms;
          if (wanted > deadline && !controller.signal.aborted) {
            deadline = wanted;
            arm();
          }
        },
      };
      const call: HookCall = {
        stage,
        signal: controller.signal,
        timeoutMs,
        isStartupComplete: () => this._didStart,
        ...(activationOutcome === undefined ? {} : { activationOutcome }),
      };
      await Promise.race([
        Promise.resolve().then(() =>
          hookTime.run(clock, () => method.call(instance, call) as unknown),
        ),
        timeout,
      ]);
    } catch (e) {
      error =
        e instanceof LifecycleTimeoutError ||
        e instanceof StartAbortedError ||
        e instanceof DeveloperError
          ? e
          : LifecycleHookError.from(e, params);
    } finally {
      clearTimeout(timer);
      stopped?.removeEventListener('abort', onStop);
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
  overriderLog.info('overrides', {
    overrides: list.map((o) => ({
      target: o.target.name,
      overrider: o.overrider.name,
      members: o.members,
    })),
  });
  for (const o of list.filter((i) => i.members.length === 0)) {
    developerWarnings.warn(
      'leyyo.core.override.empty',
      `${o.overrider.name} writes no member of ${o.target.name}`,
      {
        target: o.target.name,
        overrider: o.overrider.name,
        hint: 'An overrider replaces its target everywhere the container resolves it; one that writes no member changes nothing but the class that is made.',
        fix: `Write again the @Overridable members of ${o.target.name} that ${o.overrider.name} should change, or remove @Overrider(${o.target.name}); on purpose, put @Suppress('leyyo.core.override.empty', reason) on ${o.overrider.name}.`,
      },
      { cls: o.overrider },
    );
  }
}
