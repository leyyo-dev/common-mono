import { MultipleError } from '../errors/multiple.error.ts';
import { attachGuard } from '../provider/attach-guard.ts';
import { logger } from '../log/logger.ts';
import {
  isHookTransport,
  type DigestKey,
  type HookTransport,
  type TransportHookOptions,
} from './hook-transport.ts';

/** One attached hook: a hook object of the area, or a transport its events go through. */
interface HookEntry<H extends object> {
  readonly hook?: H;
  readonly transport?: HookTransport;
  readonly digestKey?: DigestKey;
}

/**
 * What only the packages of leyyo use of a hook set (`nam.1.6`).
 * @internal
 */
export interface HookSetLeyyo<H extends object> {
  /**
   * Calls the event `event` of every hook, with the data `build` makes for its digest key, after
   * the work and without waiting for it; a failure is logged and dropped (`docs/hooks.md`).
   * `build` runs only when a hook is attached.
   */
  emit(event: keyof H & string, build: (digestKey: DigestKey | undefined) => object): void;
  /**
   * Calls the event `event` of every hook and waits for all of them, for events that must not be
   * lost (the caller retries them): it resolves when every hook took the event and rejects when
   * one failed, with that hook's error, or a `MultipleError` of all the failures. Hooks without
   * the event's method count as taking it.
   */
  deliver(
    event: keyof H & string,
    build: (digestKey: DigestKey | undefined) => object,
  ): Promise<void>;
  /** The transports attached, for the commands a package takes through them. */
  readonly transports: readonly HookTransport[];
}

const log = logger.named('leyyo.core.hooks');

/** `runStarted` -> `run-started`, the event's part of a channel. */
const kebab = (name: string): string => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/**
 * The hooks of an area (`docs/hooks.md`): its pool exposes `hook(...)`, which takes a hook object
 * of the area's interface or a transport. Nothing is built or sent while it is empty.
 */
export class HookSet<H extends object> {
  private readonly _area: string;
  private readonly _owner: string;
  private _entries: readonly HookEntry<H>[] = [];
  private _leyyo: HookSetLeyyo<H> | undefined;

  /** Takes the area (the first part of the channels, `sql`) and the package that owns it. */
  constructor(area: string, owner: string) {
    this._area = area;
    this._owner = owner;
  }

  /** Whether no hook is attached. */
  get isEmpty(): boolean {
    return this._entries.length === 0;
  }

  /**
   * Attaches a hook: an object of the area's hook interface, or a transport whose `send` takes
   * every event on `{area}.{event}`. Only the application attaches (`attachGuard`).
   * @throws {DeveloperError} `leyyo.core.pool.attach-in-construction`,
   * `leyyo.core.pool.attach-from-package`.
   */
  add(value: H | HookTransport, options: TransportHookOptions = {}): void {
    attachGuard.check({ kind: 'hook', name: this._area, owner: this._owner });
    const entry: HookEntry<H> = isHookTransport(value)
      ? {
          transport: value,
          ...(options.digestKey === undefined ? {} : { digestKey: options.digestKey }),
        }
      : {
          hook: value,
          ...(options.digestKey === undefined ? {} : { digestKey: options.digestKey }),
        };
    this._entries = [...this._entries, entry];
  }

  /** Only for tests: forgets every hook. */
  $testReset(): void {
    this._entries = [];
  }

  /**
   * The view of the set for the packages of leyyo.
   * @internal
   */
  get $leyyo(): HookSetLeyyo<H> {
    if (this._leyyo === undefined) {
      const entries = (): readonly HookEntry<H>[] => this._entries;
      this._leyyo = {
        emit: (event, build) => {
          this._emit(event, build);
        },
        deliver: (event, build) => this._deliver(event, build),
        get transports(): readonly HookTransport[] {
          return entries()
            .map((e) => e.transport)
            .filter((t): t is HookTransport => t !== undefined);
        },
      };
    }
    return this._leyyo;
  }

  private _emit(
    event: keyof H & string,
    build: (digestKey: DigestKey | undefined) => object,
  ): void {
    for (const entry of this._entries) {
      let data: object;
      try {
        data = build(entry.digestKey);
      } catch (e) {
        log.warn('a hook event could not be built', { area: this._area, event, cause: e });
        continue;
      }
      const sent =
        entry.transport !== undefined
          ? entry.transport.send(`${this._area}.${kebab(event)}`, data)
          : this._call(entry.hook, event, data);
      sent.catch((e: unknown) => {
        log.warn('a hook failed', { area: this._area, event, cause: e });
      });
    }
  }

  private async _deliver(
    event: keyof H & string,
    build: (digestKey: DigestKey | undefined) => object,
  ): Promise<void> {
    const results = await Promise.allSettled(
      this._entries.map(async (entry) => {
        const data = build(entry.digestKey);
        await (entry.transport !== undefined
          ? entry.transport.send(`${this._area}.${kebab(event)}`, data)
          : this._call(entry.hook, event, data));
      }),
    );
    const failures = results.flatMap((r) => (r.status === 'rejected' ? [r.reason as unknown] : []));
    const [only] = failures;
    if (failures.length === 1) {
      throw only;
    }
    if (failures.length > 1) {
      throw MultipleError.of(failures, 'Hooks failed to take an event', {
        area: this._area,
        event,
      });
    }
  }

  private async _call(hook: H | undefined, event: keyof H & string, data: object): Promise<void> {
    const method = hook?.[event];
    if (typeof method === 'function') {
      await (method as (data: object) => unknown).call(hook, data);
    }
  }
}
