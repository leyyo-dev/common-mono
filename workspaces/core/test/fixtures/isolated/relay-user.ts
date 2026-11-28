import { asl, DeveloperError, Fqn, Isolated, isolated } from '@leyyo/core';
import { isolatedCtx, Period } from './shared.ts';

/** What the worker saw of its relayed calls. */
export interface RelayAnswers {
  readonly answers: readonly unknown[];
  readonly correlationId: string;
}

/** The class the relay tests run in workers: it calls the handlers of the main thread. */
@Isolated()
@Fqn('isolated-test.RelayUser')
export class RelayUser {
  /** Sends `count` calls at once, the first with a DTO, and answers what came back. */
  async sendAll(count: number): Promise<RelayAnswers> {
    isolatedCtx.set('tenantId', 't-relay');
    const calls: Promise<unknown>[] = [];
    for (let n = 0; n < count; n++) {
      const payload = n === 0 ? Object.assign(new Period(), { month: '2026-11' }) : { n };
      calls.push(isolated.relay.call('isolated-test.echo', payload));
    }
    return { answers: await Promise.all(calls), correlationId: asl.correlationId ?? '' };
  }

  /** Calls a handler that throws; its error goes on to the caller. */
  async fail(): Promise<void> {
    await isolated.relay.call('isolated-test.fail', {});
  }

  /** The key of the error of a call to a name the main thread has no handler of. */
  async callUnknown(): Promise<string> {
    try {
      await isolated.relay.call('isolated-test.missing', {});
      return 'answered';
    } catch (e) {
      return e instanceof DeveloperError ? e.code : 'other';
    }
  }

  /** Calls a handler that waits for its signal, aborted by a signal of the worker after `ms`. */
  async abortAfter(ms: number): Promise<string> {
    try {
      await isolated.relay.call('isolated-test.hang', {}, { signal: AbortSignal.timeout(ms) });
      return 'answered';
    } catch (e) {
      return e instanceof Error ? e.name : 'other';
    }
  }

  /** Calls a handler that waits for its signal; the caller aborts the isolated call. */
  async hang(): Promise<void> {
    await isolated.relay.call('isolated-test.hang', {});
  }
}
