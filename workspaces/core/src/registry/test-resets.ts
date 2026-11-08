import { MultipleError } from '../errors/multiple.error.ts';

/** A reset of a test: puts a process-wide state back to its start. */
export type TestReset = () => void | Promise<void>;

/**
 * The resets of the process-wide states (the container, the lifecycle, config, the pools of the
 * areas...), so a test kit puts all of them back with one call. Every package registers the
 * `$testReset` of its own singletons when its module loads; an application may register its own.
 */
export interface TestResets {
  /**
   * Registers `reset` under `name` (the FQN of the state, `leyyo.core.container`). A name given
   * again replaces its reset, so a module loaded twice registers once.
   */
  register(name: string, reset: TestReset): void;
  /** The registered names, in the order of their first registration. */
  readonly names: readonly string[];
  /**
   * Runs every reset, the last registered first (a package resets before the packages it builds
   * on), one after another. A failing reset doesn't stop the others; the failures are thrown
   * together as a `MultipleError` at the end. Only for tests.
   */
  $testRun(): Promise<void>;
}

class TestResetsImpl implements TestResets {
  private readonly _resets = new Map<string, TestReset>();

  register(name: string, reset: TestReset): void {
    this._resets.set(name, reset);
  }

  get names(): readonly string[] {
    return [...this._resets.keys()];
  }

  async $testRun(): Promise<void> {
    const failures: unknown[] = [];
    const failed: string[] = [];
    for (const [name, reset] of [...this._resets].reverse()) {
      try {
        await reset();
      } catch (e) {
        failures.push(e);
        failed.push(name);
      }
    }
    if (failures.length > 0) {
      throw MultipleError.of(failures, 'Some test resets failed', { names: failed });
    }
  }
}

const KEY = Symbol.for('leyyo.core.test-resets');

/** The process-wide resets; kept on globalThis, so a module reloaded in a test finds them again. */
export const testResets: TestResets = ((globalThis as Record<symbol, TestResets | undefined>)[
  KEY
] ??= new TestResetsImpl());
