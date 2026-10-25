import { DeveloperError } from '../errors/base.error.ts';
import { builtin } from '../registry/builtins.ts';
import { registry, type AnyClass, type DecoratorDef } from '../registry/registry.ts';
import { injectableDef, type KeyRef } from '../di/container.ts';

/** Stages whose hooks injectable classes can join. */
export type HookStage = 'bootstrap' | 'ready' | 'drain' | 'shutdown';

/** Options of a lifecycle hook decorator. */
export interface HookOptions {
  /** Time limit of this hook; the lifecycle's `hookTimeoutMs` by default. */
  readonly timeoutMs?: number;
  /** Runs after the hooks of the same stage of these classes, whatever the dependency order says. */
  readonly after?: readonly KeyRef[];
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

function hookDef(stage: HookStage): DecoratorDef<HookOptions | undefined> {
  const fqn = `leyyo.core.${NAMES[stage]}`;
  return builtin(fqn, () =>
    registry.define<HookOptions | undefined>({
      fqn,
      targets: ['method'],
      category: 'lifecycle',
      requiresClass: [injectableDef],
      validate(options) {
        const timeoutMs = options?.timeoutMs;
        if (timeoutMs !== undefined && (!Number.isFinite(timeoutMs) || timeoutMs <= 0)) {
          throw new DeveloperError(
            'leyyo.core.lifecycle.invalid-timeout',
            `@${NAMES[stage]} timeoutMs must be a positive number`,
            { timeoutMs },
          );
        }
      },
      onDecorate(_options, context) {
        if (context.kind === 'method' && (context.private || context.static)) {
          throw new DeveloperError(
            'leyyo.core.lifecycle.invalid-hook',
            `@${NAMES[stage]} must be on a public instance method: ${String(context.name)}`,
            { hook: NAMES[stage], member: String(context.name) },
          );
        }
      },
    }),
  );
}

const HOOK_DEFS: Readonly<Record<HookStage, DecoratorDef<HookOptions | undefined>>> = {
  bootstrap: hookDef('bootstrap'),
  ready: hookDef('ready'),
  drain: hookDef('drain'),
  shutdown: hookDef('shutdown'),
};

/** Runs the method at bootstrap, after the async providers are resolved, before the lock. */
export const OnBootstrap = HOOK_DEFS.bootstrap.factory((options?: HookOptions) =>
  HOOK_DEFS.bootstrap.decorate(options),
);

/** Runs the method once the application is locked and about to start running. */
export const OnReady = HOOK_DEFS.ready.factory((options?: HookOptions) =>
  HOOK_DEFS.ready.decorate(options),
);

/** Runs the method when shutdown starts: stop taking new work and let running work finish. */
export const OnDrain = HOOK_DEFS.drain.factory((options?: HookOptions) =>
  HOOK_DEFS.drain.decorate(options),
);

/** Runs the method at shutdown, in reverse dependency order: close connections and resources. */
export const OnShutdown = HOOK_DEFS.shutdown.factory((options?: HookOptions) =>
  HOOK_DEFS.shutdown.decorate(options),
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
