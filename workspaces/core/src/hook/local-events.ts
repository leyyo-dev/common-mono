import { BaseError, DeveloperError } from '../errors/base.error.ts';
import { builtin } from '../registry/builtins.ts';
import { registry, type AnyClass } from '../registry/registry.ts';
import { testResets } from '../registry/test-resets.ts';
import { injectableDef } from '../di/container.ts';
import { logger } from '../log/logger.ts';

/** A name of a local event: dotted, every part kebab-case (`leyyo.i18n.catalog-changed`). */
const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*(\.[a-z][a-z0-9]*(-[a-z0-9]+)*)+$/;

/**
 * A local event and the type of its data: `defineLocalEvent<{ names: string[] }>('…')`. The data
 * type lives only in TypeScript; the name is what listeners are found by.
 */
export interface LocalEvent<D> {
  readonly name: string;
  /** Never set; it only carries the data type. */
  readonly data?: D;
}

/** A listener of a local event. */
export type LocalListener<D> = (data: D) => Promise<void> | void;

/**
 * Events inside the process, the counterpart of NestJS's event emitter: the hub of an
 * application (leyyo/common-mono `docs/hooks.md`, section 6) hands what comes down to the
 * process through them, and the parts that keep a cache or a state listen. They live only in
 * memory: what must not be lost stays on a broker. Listeners are added with `on` or with
 * `@OnLocalEvent(event)` on a method of an injectable, which the lifecycle attaches at start and
 * removes at stop.
 */
export interface LocalEvents {
  /**
   * Calls the listener for every event of this kind; returns what removes it.
   */
  on<D>(event: LocalEvent<D>, listener: LocalListener<D>): () => void;
  /**
   * Calls every listener of the event, all at once, in the context of the caller, and resolves
   * when all of them are done. A listener that fails is logged (`error`) and the others go on;
   * `emit` itself never rejects. Without listeners it does nothing.
   */
  emit<D>(event: LocalEvent<D>, data: D): Promise<void>;
  /** The number of listeners of the event. */
  count(event: LocalEvent<unknown>): number;
  /** Removes every listener. Only for tests. */
  $testReset(): void;
}

const log = logger.named('leyyo.core.LocalEvents');

class LocalEventsImpl implements LocalEvents {
  private readonly _listeners = new Map<string, Set<LocalListener<unknown>>>();

  on<D>(event: LocalEvent<D>, listener: LocalListener<D>): () => void {
    const set = this._listeners.get(event.name) ?? new Set<LocalListener<unknown>>();
    const own = listener as LocalListener<unknown>;
    set.add(own);
    this._listeners.set(event.name, set);
    return () => {
      set.delete(own);
      if (set.size === 0 && this._listeners.get(event.name) === set) {
        this._listeners.delete(event.name);
      }
    };
  }

  async emit<D>(event: LocalEvent<D>, data: D): Promise<void> {
    const set = this._listeners.get(event.name);
    if (set === undefined) {
      return;
    }
    await Promise.all(
      [...set].map(async (listener) => {
        try {
          await listener(data);
        } catch (e) {
          log.error('a local event listener failed', BaseError.cast(e), { event: event.name });
        }
      }),
    );
  }

  count(event: LocalEvent<unknown>): number {
    return this._listeners.get(event.name)?.size ?? 0;
  }

  $testReset(): void {
    this._listeners.clear();
  }
}

/** The local events of the process: `localEvents.emit(TEXTS_CHANGED, { names })`. */
export const localEvents: LocalEvents = new LocalEventsImpl();

// Back to the start in a test: testResets.$testRun().
testResets.register('leyyo.core.local-events', () => {
  localEvents.$testReset();
});

/**
 * Defines a local event: its name is dotted, every part kebab-case, and starts with the FQN of
 * its package (`leyyo.i18n.catalog-changed`).
 * @throws {DeveloperError} `leyyo.core.local-event.invalid-name` for another form.
 */
export function defineLocalEvent<D>(name: string): LocalEvent<D> {
  if (!NAME.test(name)) {
    throw new DeveloperError(
      'leyyo.core.local-event.invalid-name',
      'A local event name is dotted kebab-case',
      {
        name,
        hint: 'Listeners find an event by its name; one form for every package keeps names apart and readable.',
        fix: "Name it after its package and what happened: defineLocalEvent('leyyo.i18n.catalog-changed').",
      },
    );
  }
  return { name };
}

const onLocalEventDef = builtin('leyyo.core.OnLocalEvent', () =>
  registry.define<string>({
    fqn: 'leyyo.core.OnLocalEvent',
    targets: ['method'],
    requiresClass: [injectableDef],
    category: 'lifecycle',
    onDecorate(_name, context) {
      if (context.kind === 'method' && (context.private || context.static)) {
        throw new DeveloperError(
          'leyyo.core.local-event.invalid-listener',
          `@OnLocalEvent must be on a public instance method: ${String(context.name)}`,
          {
            member: String(context.name),
            hint: 'The lifecycle attaches the listener on the instance the container creates, so it is a public instance method.',
            fix: `Make ${String(context.name)} a public instance method: drop static and the # of a private name.`,
          },
        );
      }
    },
  }),
);

/**
 * Listens to a local event with a method of an injectable; the lifecycle creates the instance at
 * start, attaches the listener before the ready hooks and removes it after the drain:
 * `@OnLocalEvent(CATALOG_CHANGED) clear(data: { names: string[] }) { ... }`.
 */
export const OnLocalEvent = onLocalEventDef.factory(<D>(event: LocalEvent<D>) =>
  onLocalEventDef.decorate(event.name),
);

/**
 * The definition of `@OnLocalEvent`, for the lifecycle.
 * @internal
 */
export const localEventDef = onLocalEventDef;

/**
 * The listener methods of a class, by event name.
 * @internal
 */
export function localListenersOf(cls: AnyClass): { member: string; event: string }[] {
  return registry
    .decoratorsOf(cls, { def: onLocalEventDef })
    .flatMap((entry) =>
      entry.member === undefined ? [] : [{ member: entry.member, event: entry.options as string }],
    );
}
