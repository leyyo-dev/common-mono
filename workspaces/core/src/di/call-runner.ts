import { BaseError } from '../errors/base.error.ts';
import { callScope, runInScope } from '../handler/scope.ts';
import { logger } from '../log/logger.ts';
import { CALL_INSTANCES, CallInstances } from './call-instances.ts';

const log = logger.named('leyyo.core.CallRunner');

/** Options of `callRunner.run`. */
export interface CallRunOptions<R> {
  /**
   * The failure a result carries without throwing (a GraphQL result with errors): when it answers
   * one, the instances get `fail` with it instead of `complete`, and the result is still returned.
   */
  readonly failureOf?: (result: R) => BaseError | undefined;
  /**
   * Runs `fn` in a fork of the active context instead of a new one: the caller's values (the
   * identity, the roles, the tenant) stay, and the call-scoped instances are its own. For work of
   * a call that goes on after it, one part at a time (an event of a GraphQL subscription).
   */
  readonly isForked?: boolean;
}

/**
 * Runs work as a call outside the handler pipeline (a transport written by hand, a test of a
 * service): the call scope of `@Injectable({ scope: 'call' })` with its ends.
 */
export interface CallRunner {
  /**
   * Runs `fn` in a new context of `kind` that owns its call-scoped instances: after a success
   * `complete` (a failure of it fails the call), after a failure `fail`, then always `release`.
   * Failures of `fail` and `release` are logged, never thrown.
   */
  run<R>(kind: string, fn: () => R | Promise<R>, options?: CallRunOptions<R>): Promise<R>;
}

class CallRunnerImpl implements CallRunner {
  run<R>(kind: string, fn: () => R | Promise<R>, options: CallRunOptions<R> = {}): Promise<R> {
    const outer = callScope();
    const enter = <T>(work: () => T): T =>
      options.isForked === true && outer?.isActive === true && outer.fork !== undefined
        ? outer.fork(kind, work)
        : runInScope(kind, work);
    return enter(async () => {
      const calls = new CallInstances();
      const scope = callScope();
      if (scope?.isActive === true) {
        scope.set(CALL_INSTANCES, calls);
      }
      try {
        let result: R;
        try {
          result = await fn();
        } catch (e) {
          const error = BaseError.cast(e);
          this._log('fail', await calls.fail(error));
          throw error;
        }
        const failure = options.failureOf?.(result);
        if (failure !== undefined) {
          this._log('fail', await calls.fail(failure));
          return result;
        }
        // A failing complete has run fail on its instance and the ones after it already.
        await calls.complete();
        return result;
      } finally {
        this._log('release', await calls.release());
      }
    });
  }

  private _log(method: string, failures: readonly unknown[]): void {
    for (const failure of failures) {
      log.error('call-scoped hook failed', BaseError.cast(failure), { method });
    }
  }
}

/** Runs work as a call outside the handler pipeline: `callRunner.run('cron', () => job.run())`. */
export const callRunner: CallRunner = new CallRunnerImpl();
