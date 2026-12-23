import { attachSignal } from './attach-signal.ts';
import { MultipleError } from '../errors/multiple.error.ts';
import { attachGuard } from '../provider/attach-guard.ts';
import { logger } from '../log/logger.ts';
import { hubSigning } from './hub-signing.ts';
import {
  isHookTransport,
  type DigestKey,
  type HookTransport,
  type HookAddOptions,
} from './hook-transport.ts';
import { hubCallTimeoutMs } from './call-timeout.ts';
import { HubTimeoutError } from './hub-timeout.error.ts';

/** One attached hook: a hook object of the area, or a transport its events go through. */
interface HookEntry<H extends object> {
  readonly hook?: H;
  readonly transport?: HookTransport;
  readonly digestKey?: DigestKey;
  /** Whether it runs also for a connection that has hooks of its own, and alone then. */
  readonly isOverride: boolean;
}

/** Whose hooks an event goes to besides the set's own (`docs/hooks.md`, section 1.1). */
export interface HookEmitScope<H extends object> {
  /** The hooks of the one instance the event is about (a connection's `.hook(...)`). */
  readonly own?: HookSet<H> | undefined;
  /** Sets of defaults above the set's own, e.g. the hooks of every data source. */
  readonly defaults?: readonly HookSet<H>[];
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
  emit(
    event: keyof H & string,
    build: (digestKey: DigestKey | undefined) => object,
    scope?: HookEmitScope<H>,
  ): void;
  /**
   * Calls the event `event` of every hook and waits for all of them, for events that must not be
   * lost (the caller retries them): it resolves when every hook took the event and rejects when
   * one failed, with that hook's error, or a `MultipleError` of all the failures. Hooks without
   * the event's method count as taking it.
   */
  deliver(
    event: keyof H & string,
    build: (digestKey: DigestKey | undefined) => object,
    scope?: HookEmitScope<H>,
  ): Promise<void>;
  /** Whether no hook would take an event of this scope. */
  isIdle(scope?: HookEmitScope<H>): boolean;
  /** The transports attached, for the commands a package takes through them. */
  readonly transports: readonly HookTransport[];
}

const log = logger.named('leyyo.core.HookSet');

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
   * every event on `{area}.{event}`. A hook with `override` runs also for a connection that has
   * hooks of its own, and replaces them. Only the application attaches (`attachGuard`).
   * @throws {DeveloperError} `leyyo.core.pool.attach-in-construction`,
   * `leyyo.core.pool.attach-from-package`.
   */
  add(value: H | HookTransport, options: HookAddOptions = {}): void {
    attachGuard.check({ kind: 'hook', name: this._area, owner: this._owner });
    const common = {
      isOverride: options.override === true,
      ...(options.digestKey === undefined ? {} : { digestKey: options.digestKey }),
    };
    const entry: HookEntry<H> = isHookTransport(value)
      ? { transport: value, ...common }
      : { hook: value, ...common };
    this._entries = [...this._entries, entry];
    attachSignal.changed();
  }

  /** Only for tests: forgets every hook. */
  $testReset(): void {
    this._entries = [];
    attachSignal.changed();
  }

  /**
   * The view of the set for the packages of leyyo.
   * @internal
   */
  get $leyyo(): HookSetLeyyo<H> {
    if (this._leyyo === undefined) {
      const entries = (): readonly HookEntry<H>[] => this._entries;
      this._leyyo = {
        emit: (event, build, scope) => {
          this._emit(event, build, scope);
        },
        deliver: (event, build, scope) => this._deliver(event, build, scope),
        isIdle: (scope) => this._isIdle(scope),
        get transports(): readonly HookTransport[] {
          return entries()
            .map((e) => e.transport)
            .filter((t): t is HookTransport => t !== undefined);
        },
      };
    }
    return this._leyyo;
  }

  /**
   * Whether `_targets` would be empty, without building it: a connection's own hooks always take
   * the event (they or the overrides above them), so only the defaults and this set are asked.
   */
  private _isIdle(scope: HookEmitScope<H> | undefined): boolean {
    if (this._entries.length > 0) {
      return false;
    }
    if (scope === undefined) {
      return true;
    }
    if (scope.own !== undefined && scope.own._entries.length > 0) {
      return false;
    }
    const defaults = scope.defaults;
    if (defaults !== undefined) {
      for (const set of defaults) {
        if (set._entries.length > 0) {
          return false;
        }
      }
    }
    return true;
  }

  /**
   * The hooks an event goes to: the defaults (the sets above, then this one); for an instance with
   * hooks of its own, those instead, unless a default overrides them.
   */
  private _targets(scope: HookEmitScope<H> | undefined): readonly HookEntry<H>[] {
    const defaults = [...(scope?.defaults ?? []).flatMap((d) => d._entries), ...this._entries];
    const own = scope?.own?._entries ?? [];
    if (own.length === 0) {
      return defaults;
    }
    const overrides = defaults.filter((e) => e.isOverride);
    return overrides.length > 0 ? overrides : own;
  }

  private _emit(
    event: keyof H & string,
    build: (digestKey: DigestKey | undefined) => object,
    scope: HookEmitScope<H> | undefined,
  ): void {
    for (const entry of this._targets(scope)) {
      let data: object;
      try {
        data = build(entry.digestKey);
      } catch (e) {
        log.warn('a hook event could not be built', e, { area: this._area, event });
        continue;
      }
      // A transport that throws at once or returns no promise never reaches the caller.
      const { transport } = entry;
      const failed = (e: unknown): void => {
        log.warn('a hook failed', e, { area: this._area, event });
      };
      try {
        this._inTime(
          transport !== undefined
            ? this._sendSigned(transport, `${this._area}.${kebab(event)}`, data)
            : this._call(entry.hook, event, data),
          event,
        ).catch(failed);
      } catch (e) {
        failed(e);
      }
    }
  }

  /** Sends an event up, signed with `HUB_REPORT_KEY` when it is set (`hubSigning.signReport`). */
  private _sendSigned(transport: HookTransport, channel: string, data: object): unknown {
    return hubSigning.sendReport(transport, channel, data);
  }

  private async _deliver(
    event: keyof H & string,
    build: (digestKey: DigestKey | undefined) => object,
    scope: HookEmitScope<H> | undefined,
  ): Promise<void> {
    const results = await Promise.allSettled(
      this._targets(scope).map(async (entry) => {
        const data = build(entry.digestKey);
        await this._inTime(
          entry.transport !== undefined
            ? this._sendSigned(entry.transport, `${this._area}.${kebab(event)}`, data)
            : this._call(entry.hook, event, data),
          event,
        );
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

  /**
   * A hook's work within `HUB_CALL_TIMEOUT_MS`: a hook that never settles neither holds the caller
   * of `deliver` nor stays out of the log; it fails as a `HubTimeoutError` (`0` turns it off).
   */
  private _inTime(work: unknown, event: string): Promise<void> {
    const answer = Promise.resolve(work).then(() => undefined);
    const timeoutMs = hubCallTimeoutMs();
    if (timeoutMs === 0) {
      return answer;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new HubTimeoutError({ step: 'hook', area: this._area, event, timeoutMs }));
      }, timeoutMs);
      // Node keeps the process alive for a pending timer; browsers have no unref.
      (timer as { unref?: () => void }).unref?.();
    });
    return Promise.race([answer, timeout]).finally(() => {
      clearTimeout(timer);
    });
  }

  private async _call(hook: H | undefined, event: keyof H & string, data: object): Promise<void> {
    const method = hook?.[event];
    if (typeof method === 'function') {
      await (method as (data: object) => unknown).call(hook, data);
    }
  }
}
