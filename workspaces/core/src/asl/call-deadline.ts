import { AsyncLocalStorage } from 'node:async_hooks';
import { MAX_TIMER_MS } from '../constants.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { token } from '../di/token.ts';
import { asl, type AslFrame } from './asl.ts';
import { CallDeadlineError } from './call-deadline.error.ts';
import type { HeaderBag } from './correlation.ts';
import { headerAliases } from './header-aliases.ts';

/**
 * The header of the time left: the name of draft-thomson-hybi-http-timeout (`Request-Timeout`, the
 * only HTTP draft for it), in seconds as there, with up to three decimals for the millisecond
 * precision of gRPC's `grpc-timeout`.
 */
const HEADER = 'Request-Timeout';
/** Seconds, with up to three decimals: `5`, `0.25`, `12.5`. */
const SECONDS = /^\d{1,10}(\.\d{1,3})?$/;
/**
 * The header of a message's deadline: a time, since a message waits in a broker or a queue for a
 * time nobody knows when it is written, so a time left would grow by the wait.
 */
const MESSAGE_HEADER = 'Deadline';
/** ISO 8601 in UTC, with up to three decimals of the second: `2026-12-19T10:15:00.250Z`. */
const UTC_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

/** The deadline of a call in its context; the signal is made when it is first asked for. */
interface Deadline {
  /** When it passes, epoch milliseconds. */
  readonly at: number;
  /** The milliseconds it was set with, for the error. */
  readonly timeoutMs: number;
  /** The context it was set in: its run is the call. */
  readonly owner: AslFrame;
  signal?: AbortSignal;
}

/** What the timer of a deadline aborts: held while the call runs, known weakly after it. */
interface Hold {
  controller: AbortController | undefined;
  readonly weak: WeakRef<AbortController>;
}

/** Runs a function in no context: the one of the module's load, before any call. */
const OUTSIDE = AsyncLocalStorage.snapshot();

/** Keeps the controller of a signal as long as the signal, so what holds one can be aborted. */
const CONTROLLERS = new WeakMap<AbortSignal, AbortController>();

/** Clears the timer of a signal nothing holds anymore. */
const UNHELD = new FinalizationRegistry<ReturnType<typeof setTimeout>>((timer) => {
  clearTimeout(timer);
});

/** The deadline of the active context; forks share it, so work started by the call ends with it. */
const DEADLINE = token<Deadline>('leyyo.core.CallDeadline', { snapshot: 'omit' });

/**
 * The deadline of a call across services: a caller says how long it waits (`Request-Timeout: 2.5`),
 * the call keeps it in its context with an `AbortSignal`, and every outgoing call sends the time
 * that is left, so a service never works for an answer nobody waits for anymore. Transports read
 * it (`fromInbound`) and write it (`toHeaders`); handlers pass `signal` on. A message of a broker
 * or a queue carries a time instead (`Deadline`, `toMessage` and `fromMessage`), given per
 * publish.
 * @see draft-thomson-hybi-http-timeout
 * @see gRPC over HTTP/2
 */
export interface CallDeadline {
  /** The header name: `Request-Timeout`. */
  readonly header: string;
  /**
   * The milliseconds left in incoming headers (any case, or `X-Request-Timeout`): decimal seconds
   * with up to three decimals, at most 2147483647 ms; `undefined` when missing or malformed.
   */
  fromHeaders(headers: HeaderBag): number | undefined;
  /**
   * Gives the active context a deadline `ms` from now; an earlier deadline it already has stays,
   * so a deadline only ever gets shorter. Nothing outside a context.
   */
  set(ms: number): void;
  /** Reads the header of an incoming call into its context (`fromHeaders`, then `set`). */
  fromInbound(headers: HeaderBag): void;
  /** The milliseconds left (`0` once passed), or `undefined` when the call has no deadline. */
  readonly remainingMs: number | undefined;
  /**
   * Aborted with a `CallDeadlineError` when the deadline passes; `undefined` without one. Its
   * timer is made at the first read and keeps no process alive.
   */
  readonly signal: AbortSignal | undefined;
  /**
   * Writes the time left into outgoing headers, as decimal seconds: the smaller of the deadline,
   * `limitMs` (the time the sender waits) and a value the headers already hold; nothing when
   * there is neither a deadline nor a limit.
   */
  toHeaders(headers: Record<string, string>, limitMs?: number): void;
  /** The header name of a message's deadline: `Deadline`. */
  readonly messageHeader: string;
  /**
   * Writes the deadline of a message (an event of a broker, a job of a queue) into its headers:
   * the time after which it is not run anymore, as ISO 8601 in UTC (`Deadline:
   * 2026-12-19T10:15:00.250Z`); a value the headers already hold is replaced. The time is the one
   * the publisher gives for this message, never the deadline of the call that publishes it: a job
   * enqueued by a request is meant to outlive it. `Request-Timeout` is not written to messages:
   * read at delivery, the time left would grow by the time the message waited.
   * @see ISO 8601
   * @throws {DeveloperError} `leyyo.core.call-deadline.invalid-time` when `at` is not a time.
   */
  toMessage(headers: Record<string, string>, at: Date | number): void;
  /**
   * Reads the deadline of a delivered message (`Deadline`, any case, or `X-Deadline`) into the
   * active context (as `set` does: an earlier deadline stays) and answers the milliseconds left:
   * `0` for a message past its deadline, which the transport does not run; `undefined` when the
   * header is missing or malformed. Outside a context it only answers.
   */
  fromMessage(headers: HeaderBag): number | undefined;
}

class CallDeadlineImpl implements CallDeadline {
  get header(): string {
    return HEADER;
  }

  fromHeaders(headers: HeaderBag): number | undefined {
    const value = headerAliases.find(headers, HEADER)?.trim();
    if (value === undefined || !SECONDS.test(value)) {
      return undefined;
    }
    return Math.min(Math.round(Number(value) * 1000), MAX_TIMER_MS);
  }

  set(ms: number): void {
    const owner = asl.$leyyo.active();
    if (owner === undefined || !Number.isFinite(ms)) {
      return;
    }
    const timeoutMs = Math.max(0, Math.min(Math.floor(ms), MAX_TIMER_MS));
    const at = Date.now() + timeoutMs;
    const current = asl.find(DEADLINE);
    if (current === undefined || at < current.at) {
      asl.set(DEADLINE, { at, timeoutMs, owner });
    }
  }

  fromInbound(headers: HeaderBag): void {
    const ms = this.fromHeaders(headers);
    if (ms !== undefined) {
      this.set(ms);
    }
  }

  get remainingMs(): number | undefined {
    const deadline = asl.find(DEADLINE);
    return deadline === undefined ? undefined : Math.max(0, deadline.at - Date.now());
  }

  get signal(): AbortSignal | undefined {
    const deadline = asl.find(DEADLINE);
    if (deadline === undefined) {
      return undefined;
    }
    if (deadline.signal === undefined) {
      const controller = new AbortController();
      const { timeoutMs } = deadline;
      const left = deadline.at - Date.now();
      if (left <= 0) {
        controller.abort(new CallDeadlineError({ timeoutMs }));
      } else {
        this._abortLater(deadline, controller, left);
      }
      deadline.signal = controller.signal;
    }
    return deadline.signal;
  }

  /**
   * Aborts the signal of a deadline once it passes. The caller picks the time (up to 24 days), so
   * a timer that held the call until then would let any client fill the memory with calls that
   * ended long ago: it is made outside the call's context (a timer keeps the one it was made in)
   * and holds the signal only while the call runs. Afterwards it knows it weakly: work the call
   * left behind is still aborted, and once nothing holds the signal the timer is cleared.
   */
  private _abortLater(deadline: Deadline, controller: AbortController, left: number): void {
    const { timeoutMs, owner } = deadline;
    const { signal } = controller;
    CONTROLLERS.set(signal, controller);
    const hold: Hold = { controller, weak: new WeakRef(controller) };
    UNHELD.register(signal, this._timerOf(hold, timeoutMs, left));
    const letGo = (): void => {
      hold.controller = undefined;
    };
    // The run answers its promise only after its first synchronous part, which may be running now.
    queueMicrotask(() => {
      const ended = asl.$leyyo.endOf(owner);
      if (ended === undefined) {
        letGo();
      } else {
        ended.then(letGo, letGo);
      }
    });
  }

  /**
   * The timer of a deadline, in a method of its own: closures of one function share its variables,
   * so made in `_abortLater` it would hold the call's context through them.
   */
  private _timerOf(hold: Hold, timeoutMs: number, left: number): ReturnType<typeof setTimeout> {
    const timer = OUTSIDE(() =>
      setTimeout(() => {
        (hold.controller ?? hold.weak.deref())?.abort(new CallDeadlineError({ timeoutMs }));
      }, left),
    );
    (timer as { unref?: () => void }).unref?.();
    return timer;
  }

  toHeaders(headers: Record<string, string>, limitMs?: number): void {
    const lower = HEADER.toLowerCase();
    const given = Object.keys(headers).find((k) => k.toLowerCase() === lower);
    const candidates = [this.remainingMs, limitMs];
    if (given !== undefined) {
      candidates.push(this.fromHeaders({ [lower]: headers[given] }));
      Reflect.deleteProperty(headers, given);
    }
    const values = candidates.filter((v): v is number => v !== undefined && Number.isFinite(v));
    if (values.length === 0) {
      return;
    }
    const ms = Math.max(0, Math.floor(Math.min(...values)));
    headers[HEADER] = String(ms / 1000);
  }

  get messageHeader(): string {
    return MESSAGE_HEADER;
  }

  toMessage(headers: Record<string, string>, at: Date | number): void {
    const time = typeof at === 'number' ? at : at.getTime();
    // The range of a Date: past it `toISOString` throws a native error.
    if (!Number.isFinite(time) || Math.abs(time) > 8.64e15) {
      throw new DeveloperError(
        'leyyo.core.call-deadline.invalid-time',
        `Not a time for the deadline of a message: ${String(at)}`,
        {
          hint: 'The deadline of a message is a point in time (a Date, or epoch milliseconds), written to its Deadline header; a message past it is not run.',
          fix: 'Give a valid Date or epoch milliseconds, e.g. new Date(Date.now() + 60_000), or leave the deadline out.',
        },
      );
    }
    const lower = MESSAGE_HEADER.toLowerCase();
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === lower) {
        Reflect.deleteProperty(headers, key);
      }
    }
    headers[MESSAGE_HEADER] = new Date(Math.floor(time)).toISOString();
  }

  fromMessage(headers: HeaderBag): number | undefined {
    const value = headerAliases.find(headers, MESSAGE_HEADER)?.trim();
    if (value === undefined || !UTC_TIME.test(value)) {
      return undefined;
    }
    const at = Date.parse(value);
    if (Number.isNaN(at)) {
      return undefined;
    }
    const left = Math.max(0, at - Date.now());
    this.set(left);
    return left;
  }
}

/** The deadline of the active call: `callDeadline.remainingMs`, `callDeadline.signal`. */
export const callDeadline: CallDeadline = new CallDeadlineImpl();
