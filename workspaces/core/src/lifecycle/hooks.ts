import { DeveloperError } from '../errors/base.error.ts';
import { builtin } from '../registry/builtins.ts';
import {
  registry,
  type AnyClass,
  type DecoratorDef,
  type DecoratorSpec,
} from '../registry/registry.ts';
import { injectableDef, type KeyRef } from '../di/container.ts';
import { MAX_TIMER_MS } from '../constants.ts';

/**
 * Stages whose hooks injectable classes can join. `verify` and `serve` are no states of the
 * lifecycle: their hooks run in `ready`, `verify` after every ready hook (`@OnVerify`), `serve`
 * after every check of the start (`@OnServe`).
 */
export type HookStage = 'bootstrap' | 'ready' | 'verify' | 'serve' | 'drain' | 'shutdown';

/** Options of a lifecycle hook decorator. */
export interface HookOptions {
  /** Time limit of this hook; the lifecycle's `hookTimeoutMs` by default. */
  readonly timeoutMs?: number;
  /** Runs after the hooks of the same stage of these classes, whatever the dependency order says. */
  readonly after?: readonly KeyRef[];
  /**
   * Runs before the hooks of the same stage of these classes, whatever the dependency order says:
   * a class that adds to another's work (routes to a server that listens in the same stage) says
   * so itself, without the other knowing it. A class missing from the container is ignored.
   */
  readonly before?: readonly KeyRef[];
  /**
   * Runs at the same time as the concurrent hooks next to it in the stage's order (common-227),
   * when none of them depends on another: through the container (what one injects, directly or
   * through other classes) or through `after` / `before`. A hook without it waits for every hook
   * before it and holds every hook after it, as before. Only the hooks of a start stage
   * (`bootstrap`, `ready`, `verify`, `serve`); a stop runs one hook after another.
   */
  readonly concurrent?: boolean;
}

/**
 * What a lifecycle hook is called with: `hook(call)`. A hook that takes no parameter ignores it.
 */
export interface HookCall {
  readonly stage: HookStage;
  /**
   * Aborted when the hook runs past its time limit (its reason is the `LifecycleTimeoutError`);
   * a hook that waits on something long passes it on, so it stops instead of running on behind
   * a start or a shutdown that went ahead.
   */
  readonly signal: AbortSignal;
  /** Milliseconds the hook has, its own limit or what is left of the stage's. */
  readonly timeoutMs: number;
  /** Reads whether this application's full startup succeeded. Synthetic hook calls may omit it. */
  readonly isStartupComplete?: () => boolean;
  /** Serve outcome for the current application or lazy unit. Register work without awaiting it in the hook. */
  readonly activationOutcome?: Promise<boolean>;
}

/** A hook of a class: the method to call and its options. */
export interface HookEntry {
  readonly member: string;
  readonly options: HookOptions;
}

const NAMES: Readonly<Record<HookStage, string>> = {
  bootstrap: 'OnBootstrap',
  ready: 'OnReady',
  verify: 'OnVerify',
  serve: 'OnServe',
  drain: 'OnDrain',
  shutdown: 'OnShutdown',
};

/**
 * The rules every hook decorator shares: its category, the check of its options and of the method
 * it is put on. Each hook is defined on its own below, so the build reads its FQN and targets.
 */
function hookRules(
  stage: HookStage,
): Pick<DecoratorSpec<HookOptions | undefined>, 'category' | 'validate' | 'onDecorate'> {
  return {
    category: 'lifecycle',
    validate(options) {
      if (options?.concurrent === true && (stage === 'drain' || stage === 'shutdown')) {
        throw new DeveloperError(
          'leyyo.core.lifecycle.concurrent-stop',
          `@${NAMES[stage]} cannot be concurrent: a stop runs one hook after another`,
          {
            hook: NAMES[stage],
            hint: 'A stop shares its time between its hooks one after another (the shutdown budget) and closes what the later hooks still use; only the hooks of a start stage run together.',
            fix: `Remove concurrent from @${NAMES[stage]}({ ... }).`,
          },
        );
      }
      const timeoutMs = options?.timeoutMs;
      if (
        timeoutMs !== undefined &&
        (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > MAX_TIMER_MS)
      ) {
        throw new DeveloperError(
          'leyyo.core.lifecycle.invalid-timeout',
          `@${NAMES[stage]} timeoutMs must be a positive number up to ${String(MAX_TIMER_MS)}`,
          {
            timeoutMs,
            hint: `A hook fails when it runs longer than its timeoutMs, so only a positive finite time can be met; above ${String(MAX_TIMER_MS)} ms (the longest timer of Node) the timer would fire after 1 ms.`,
            fix: `Give a positive number of milliseconds: @${NAMES[stage]}({ timeoutMs: 5000 }), or leave it out for the lifecycle's hookTimeoutMs.`,
          },
        );
      }
    },
    onDecorate(_options, context) {
      if (context.kind === 'method' && (context.private || context.static)) {
        throw new DeveloperError(
          'leyyo.core.lifecycle.invalid-hook',
          `@${NAMES[stage]} must be on a public instance method: ${String(context.name)}`,
          {
            hook: NAMES[stage],
            member: String(context.name),
            hint: 'The lifecycle calls hooks on the instance the container creates, so they are public instance methods.',
            fix: `Make ${String(context.name)} a public instance method: drop static and the # of a private name.`,
          },
        );
      }
    },
  };
}

const onBootstrapDef = builtin('leyyo.core.OnBootstrap', () =>
  registry.define<HookOptions | undefined, 'method'>({
    fqn: 'leyyo.core.OnBootstrap',
    targets: ['method'],
    requiresClass: [injectableDef],
    ...hookRules('bootstrap'),
  }),
);
const onReadyDef = builtin('leyyo.core.OnReady', () =>
  registry.define<HookOptions | undefined, 'method'>({
    fqn: 'leyyo.core.OnReady',
    targets: ['method'],
    requiresClass: [injectableDef],
    ...hookRules('ready'),
  }),
);
const onVerifyDef = builtin('leyyo.core.OnVerify', () =>
  registry.define<HookOptions | undefined, 'method'>({
    fqn: 'leyyo.core.OnVerify',
    targets: ['method'],
    requiresClass: [injectableDef],
    ...hookRules('verify'),
  }),
);
const onServeDef = builtin('leyyo.core.OnServe', () =>
  registry.define<HookOptions | undefined, 'method'>({
    fqn: 'leyyo.core.OnServe',
    targets: ['method'],
    requiresClass: [injectableDef],
    ...hookRules('serve'),
  }),
);
const onDrainDef = builtin('leyyo.core.OnDrain', () =>
  registry.define<HookOptions | undefined, 'method'>({
    fqn: 'leyyo.core.OnDrain',
    targets: ['method'],
    requiresClass: [injectableDef],
    ...hookRules('drain'),
  }),
);
const onShutdownDef = builtin('leyyo.core.OnShutdown', () =>
  registry.define<HookOptions | undefined, 'method'>({
    fqn: 'leyyo.core.OnShutdown',
    targets: ['method'],
    requiresClass: [injectableDef],
    ...hookRules('shutdown'),
  }),
);

const HOOK_DEFS: Readonly<Record<HookStage, DecoratorDef<HookOptions | undefined>>> = {
  bootstrap: onBootstrapDef,
  ready: onReadyDef,
  verify: onVerifyDef,
  serve: onServeDef,
  drain: onDrainDef,
  shutdown: onShutdownDef,
};

/** Runs the method at bootstrap, after the async providers are resolved, before the lock. */
export const OnBootstrap = onBootstrapDef.factory((options?: HookOptions) =>
  onBootstrapDef.decorate(options),
);

/** Runs the method once the application is locked and about to start running. */
export const OnReady = onReadyDef.factory((options?: HookOptions) => onReadyDef.decorate(options));

/**
 * Runs the method after every `@OnReady` hook of every class, and after the loads they deferred
 * (`lifecycle.defer`, units loaded by them), before the hub starts and the application counts as
 * running: for checks that must see everything registered while ready (each relation names a
 * source that some class registered). Ordering:
 * - all `@OnReady` hooks end before the first `@OnVerify` hook starts, whatever the classes;
 * - the verify hooks run among themselves in dependency order; `after` and `before` order them
 *   only against other verify hooks;
 * - a unit loaded while the application runs runs its verify hooks after its own ready hooks.
 *
 * A verify hook checks; it opens nothing and registers nothing (what it registered would miss the
 * hooks before it). A throw or a timeout stops the start like a failing ready hook: the instances
 * created so far are shut down and the state becomes `failed`.
 */
export const OnVerify = onVerifyDef.factory((options?: HookOptions) =>
  onVerifyDef.decorate(options),
);

/**
 * Runs the method once every check of the start passed, right before the application counts as
 * running: after the `@OnVerify` hooks, the hub's start and the registry checks. A server opens
 * its port here (it mounts its routes in `@OnReady`), so a start that fails never opens a port,
 * not even for a moment (common-1759). A throw or a timeout stops the start like a failing ready
 * hook: the instances created so far are shut down and the state becomes `failed`. A unit loaded
 * while the application runs runs its serve hooks after its verify hooks.
 */
export const OnServe = onServeDef.factory((options?: HookOptions) => onServeDef.decorate(options));

/** Runs the method when shutdown starts: stop taking new work and let running work finish. */
export const OnDrain = onDrainDef.factory((options?: HookOptions) => onDrainDef.decorate(options));

/** Runs the method at shutdown, in reverse dependency order: close connections and resources. */
export const OnShutdown = onShutdownDef.factory((options?: HookOptions) =>
  onShutdownDef.decorate(options),
);

/**
 * Definition of a stage's hook decorator.
 * @internal
 */
export function hookDefOf(stage: HookStage): DecoratorDef<HookOptions | undefined> {
  return HOOK_DEFS[stage];
}

/**
 * Hooks of the class for the stage, inherited ones included.
 * @internal
 */
export function hooksOf(cls: AnyClass, stage: HookStage): HookEntry[] {
  return registry
    .decoratorsOf(cls, { def: HOOK_DEFS[stage] })
    .flatMap((entry) =>
      entry.member === undefined
        ? []
        : [{ member: entry.member, options: (entry.options as HookOptions | undefined) ?? {} }],
    );
}
