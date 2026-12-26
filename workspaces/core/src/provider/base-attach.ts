import { DeveloperError } from '../errors/base.error.ts';
import { testResets } from '../registry/test-resets.ts';
import { attachGuard } from './attach-guard.ts';

/**
 * What an attach can add: the setup of a provider or of a data source, an `HttpClient`, the setup
 * of a store; everything whose `attach()` puts it into its pool.
 */
export interface Attachable {
  /** Puts it into its pool; what it returns is its own. */
  attach(): unknown;
}

/** The step of an attach that runs now: `ancestors()` takes `use`, `process()` takes `add`. */
type AttachStep = 'ancestors' | 'process';

/** Which attaches ran in this process, and which run now. */
class AttachRuns {
  private readonly _done = new Set<BaseAttach>();
  /** The attaches running now, the one the application applied first. */
  private readonly _open: BaseAttach[] = [];

  /**
   * Runs `work` for `attach`, unless it ran already.
   * @throws {DeveloperError} `leyyo.core.attach.circular` when it is running already.
   */
  once(attach: BaseAttach, work: () => void): void {
    if (this._done.has(attach)) {
      return;
    }
    const from = this._open.indexOf(attach);
    if (from >= 0) {
      const path = [...this._open.slice(from), attach].map((a) => a.constructor.name);
      throw new DeveloperError(
        'leyyo.core.attach.circular',
        `Attaches use each other in a circle: ${path.join(' -> ')}`,
        {
          path,
          hint: 'The ancestors of an attach run before it, so an attach cannot be an ancestor of itself.',
          fix: `Remove one use(...) of the circle, or move what both need into a third attach that both use.`,
        },
      );
    }
    this._open.push(attach);
    try {
      work();
    } finally {
      this._open.pop();
    }
    this._done.add(attach);
  }

  /** Only for tests: every attach may run again. */
  $testReset(): void {
    this._done.clear();
    this._open.length = 0;
  }
}

const attachRuns = new AttachRuns();
testResets.register('leyyo.core.attach-runs', () => {
  attachRuns.$testReset();
});

/**
 * Base of an attach: the one place that says what an application runs on (its databases, caches,
 * brokers, servers), in `src/leyyo/attach.ts`. `process()` adds the application's own choices,
 * `ancestors()` names the attaches it builds on, e.g. the company's standard one from a library.
 *
 * ```ts
 * class Attach extends BaseAttach {
 *   protected override ancestors(): void {
 *     this.use(acmeStandardAttach);
 *   }
 *   protected process(): void {
 *     this.add(SqlPostgres.named('orders').configure(SQL_POSTGRES_ORDERS_CONFIG));
 *   }
 * }
 * export const attach = new Attach();
 * ```
 *
 * The entry point calls `attach.apply()` before `lifecycle.start()`. Creating an attach, or
 * importing a library that has one, attaches nothing. Connections open at the start, never here.
 */
export abstract class BaseAttach {
  private _step: AttachStep | undefined;

  /**
   * Runs the ancestors, each with its own ancestors first, then what this attach adds. An attach
   * reached by two ways runs once, and a second `apply()` does nothing. Only the application calls
   * it; the attach of a library runs because an application uses it.
   * @throws {DeveloperError} `leyyo.core.pool.attach-from-package` when a package calls it,
   * `leyyo.core.pool.attach-in-construction` while the container creates an instance,
   * `leyyo.core.attach.circular` for a circle of `use`, `leyyo.core.attach.async` for an async
   * step, and the errors of what it adds: a name the pool holds already is refused, also when a
   * library's attach added it.
   */
  apply(): void {
    attachGuard.check({ kind: 'attach', name: this.constructor.name, owner: '@leyyo/core' });
    attachGuard.$leyyo.applying(() => {
      this._run();
    });
  }

  /** Names the attaches that run before this one, one `use(...)` each; none by default. */
  protected ancestors(): void {
    // None by default.
  }

  /** Adds what this attach is about, one `add(...)` each; create the setups here. */
  protected abstract process(): void;

  /**
   * Runs another attach before this one; only inside `ancestors()`.
   * @throws {DeveloperError} `leyyo.core.attach.wrong-step` outside it.
   */
  protected use(ancestor: BaseAttach): void {
    this._assertStep('use', 'ancestors');
    ancestor._run();
  }

  /**
   * Attaches one item; only inside `process()`.
   * @throws {DeveloperError} `leyyo.core.attach.wrong-step` outside it, and the errors of the
   * item's `attach()`.
   */
  protected add(item: Attachable): void {
    this._assertStep('add', 'process');
    item.attach();
  }

  private _run(): void {
    attachRuns.once(this, () => {
      this._runStep('ancestors');
      this._runStep('process');
    });
  }

  private _runStep(step: AttachStep): void {
    this._step = step;
    try {
      // An `async` method fits a `void` one, and what follows its first `await` would come too late.
      const result = (this as unknown as Record<AttachStep, () => unknown>)[step]();
      if (result instanceof Promise) {
        // Its own failure (an `add` after the `await`) is this mistake again.
        result.catch(() => undefined);
        throw new DeveloperError(
          'leyyo.core.attach.async',
          `${step}() of ${this.constructor.name} is async; an attach runs at once`,
          {
            attach: this.constructor.name,
            step,
            hint: 'Everything is attached before the application starts, so nothing waits for an async step and the start would miss what it adds.',
            fix: `Remove async from ${step}(). Give a setup its config token or class (.configure(X_CONFIG)) instead of a value you would wait for; the start reads it.`,
          },
        );
      }
    } finally {
      this._step = undefined;
    }
  }

  private _assertStep(method: 'use' | 'add', step: AttachStep): void {
    if (this._step === step) {
      return;
    }
    const name = this.constructor.name;
    throw new DeveloperError(
      'leyyo.core.attach.wrong-step',
      `${method}() of ${name} is called outside ${step}()`,
      {
        attach: name,
        method,
        hint: 'use(...) belongs to ancestors() and add(...) to process(), so creating or importing an attach connects nothing and the ancestors always run first.',
        fix: `Move the call into ${step}() of ${name}: protected ${step}(): void { this.${method}(...); }`,
      },
    );
  }
}
