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

/** Stages whose hooks injectable classes can join. */
export type HookStage = 'bootstrap' | 'ready' | 'drain' | 'shutdown';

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
}

/** A hook of a class: the method to call and its options. */
export interface HookEntry {
  readonly member: string;
  readonly options: HookOptions;
}

const NAMES: Readonly<Record<HookStage, string>> = {
  bootstrap: 'OnBootstrap',
  ready: 'OnReady',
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
  registry.define<HookOptions | undefined>({
    fqn: 'leyyo.core.OnBootstrap',
    targets: ['method'],
    requiresClass: [injectableDef],
    ...hookRules('bootstrap'),
  }),
);
const onReadyDef = builtin('leyyo.core.OnReady', () =>
  registry.define<HookOptions | undefined>({
    fqn: 'leyyo.core.OnReady',
    targets: ['method'],
    requiresClass: [injectableDef],
    ...hookRules('ready'),
  }),
);
const onDrainDef = builtin('leyyo.core.OnDrain', () =>
  registry.define<HookOptions | undefined>({
    fqn: 'leyyo.core.OnDrain',
    targets: ['method'],
    requiresClass: [injectableDef],
    ...hookRules('drain'),
  }),
);
const onShutdownDef = builtin('leyyo.core.OnShutdown', () =>
  registry.define<HookOptions | undefined>({
    fqn: 'leyyo.core.OnShutdown',
    targets: ['method'],
    requiresClass: [injectableDef],
    ...hookRules('shutdown'),
  }),
);

const HOOK_DEFS: Readonly<Record<HookStage, DecoratorDef<HookOptions | undefined>>> = {
  bootstrap: onBootstrapDef,
  ready: onReadyDef,
  drain: onDrainDef,
  shutdown: onShutdownDef,
};

/** Runs the method at bootstrap, after the async providers are resolved, before the lock. */
export const OnBootstrap = onBootstrapDef.factory((options?: HookOptions) =>
  onBootstrapDef.decorate(options),
);

/** Runs the method once the application is locked and about to start running. */
export const OnReady = onReadyDef.factory((options?: HookOptions) => onReadyDef.decorate(options));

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
