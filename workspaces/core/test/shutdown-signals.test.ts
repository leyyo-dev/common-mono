import { afterEach, beforeEach, describe, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import { shutdownSignals } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

type Listener = (...args: unknown[]) => void;

const SIGNALS = ['SIGTERM', 'SIGINT'] as const;
let saved: Map<string, Listener[]>;

/** A running lifecycle whose stop answers `results`. */
function stoppable(results: readonly { readonly error?: unknown }[] = []) {
  return { stop: vi.fn(() => Promise.resolve(results)) };
}

// The test runner may listen to the signals itself; put its listeners aside for each test.
beforeEach(() => {
  saved = new Map(SIGNALS.map((s) => [s, process.listeners(s) as Listener[]]));
  for (const signal of SIGNALS) {
    process.removeAllListeners(signal);
  }
});

afterEach(() => {
  shutdownSignals.$testReset();
  vi.restoreAllMocks();
  for (const [signal, listeners] of saved) {
    process.removeAllListeners(signal);
    for (const listener of listeners) {
      process.on(signal, listener);
    }
  }
});

describe('shutdownSignals', () => {
  test('[common-t1351] listens to SIGTERM and SIGINT while a lifecycle runs and lets go after', () => {
    const lifecycle = stoppable();
    shutdownSignals.take(lifecycle);
    assert.equal(shutdownSignals.isListening, true);
    assert.equal(process.listenerCount('SIGTERM'), 1);
    assert.equal(process.listenerCount('SIGINT'), 1);
    shutdownSignals.release(lifecycle);
    assert.equal(shutdownSignals.isListening, false);
    assert.equal(process.listenerCount('SIGTERM'), 0);
  });

  test('[common-t1352] takes nothing when another owner listens already', () => {
    const own = vi.fn();
    process.on('SIGTERM', own);
    shutdownSignals.take(stoppable());
    assert.equal(shutdownSignals.isListening, false);
    assert.equal(process.listenerCount('SIGTERM'), 1);
    process.off('SIGTERM', own);
  });

  test('[common-t1353] a signal stops every running lifecycle once and exits with 0', async () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    const first = stoppable();
    const second = stoppable();
    const told: string[] = [];
    shutdownSignals.take(first, (signal) => told.push(signal));
    shutdownSignals.take(second);
    process.emit('SIGTERM');
    process.emit('SIGINT');
    await testTool.until(() => exit.mock.calls.length > 0);
    assert.deepEqual(told, ['SIGTERM']);
    assert.equal(first.stop.mock.calls.length, 1);
    assert.equal(second.stop.mock.calls.length, 1);
    assert.deepEqual(exit.mock.calls, [[0]]);
  });

  test('[common-t1354] exits with 1 when a hook of a stop failed', async () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    shutdownSignals.take(stoppable([{}, { error: new Error('hook failed') }]));
    process.emit('SIGTERM');
    await testTool.until(() => exit.mock.calls.length > 0);
    assert.deepEqual(exit.mock.calls, [[1]]);
  });
});
