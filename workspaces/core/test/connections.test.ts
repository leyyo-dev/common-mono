import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  connections,
  DeveloperError,
  logger,
  ServiceUnavailableError,
  testResets,
} from '@leyyo/core';

afterEach(async () => {
  vi.useRealTimers();
  await testResets.$testRun();
});

class TestUnavailableError extends ServiceUnavailableError {}

/** A connection whose open fails while `state.isDown`. */
function spec(name: string, state: { isDown: boolean; opens: number }) {
  return {
    area: 'test-area',
    name,
    open: () => {
      state.opens += 1;
      return state.isDown ? Promise.reject(new TestUnavailableError()) : Promise.resolve();
    },
    unavailable: () => new TestUnavailableError(),
  };
}

describe('[46.1] connections', () => {
  it('[46.1.1] a required connection that cannot open rethrows its error', async () => {
    const state = { isDown: true, opens: 0 };
    await expect(connections.open(spec('main', state))).rejects.toBeInstanceOf(
      TestUnavailableError,
    );
    expect(connections.find('test-area', 'main')?.isRequired).toBe(true);
  });

  it('[46.1.2] an optional one is logged down once, tried again in the background and logged back', async () => {
    vi.useFakeTimers();
    const lines = logger.$testCapture();
    const state = { isDown: true, opens: 0 };
    connections.markOptional('test-area', 'cache');
    const connection = await connections.open(spec('cache', state));
    expect(connection.isRequired).toBe(false);
    expect(connection.isUp).toBe(false);
    expect(() => {
      connection.assertUp();
    }).toThrow(TestUnavailableError);
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(2000);
    expect(state.opens).toBe(3);
    state.isDown = false;
    await vi.advanceTimersByTimeAsync(4000);
    expect(connection.isUp).toBe(true);
    connection.assertUp();
    expect(lines.map((l) => l.message)).toEqual(['connection down', 'connection back']);
    expect(lines[0]?.fields).toMatchObject({
      area: 'test-area',
      connection: 'cache',
      required: false,
    });
  });

  it('[46.1.3] operations report: an unavailable error marks it down once, a success up', () => {
    const lines = logger.$testCapture();
    connections.markOptional('test-area', 'cache');
    return connections.open(spec('cache', { isDown: false, opens: 0 })).then((connection) => {
      connection.report(new Error('a query failed'));
      expect(connection.isUp).toBe(true);
      connection.report(new TestUnavailableError());
      connection.report(new TestUnavailableError());
      expect(connection.isUp).toBe(false);
      connection.report();
      expect(connection.isUp).toBe(true);
      expect(lines.map((l) => l.message)).toEqual(['connection down', 'connection back']);
    });
  });

  it('[46.1.4] a required one down never fails fast and is not tried in the background', async () => {
    vi.useFakeTimers();
    const state = { isDown: false, opens: 0 };
    const connection = await connections.open(spec('main', state));
    connection.report(new TestUnavailableError());
    expect(connection.isUp).toBe(false);
    connection.assertUp();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(state.opens).toBe(1);
  });

  it('[46.1.5] users are kept once; stop ends the tries of an area', async () => {
    vi.useFakeTimers();
    const state = { isDown: true, opens: 0 };
    connections.markOptional('test-area', 'cache');
    const connection = await connections.open(spec('cache', state));
    connection.use('OrderRepo');
    connection.use('OrderRepo');
    connection.use('ItemRepo');
    expect(connection.users).toEqual(['OrderRepo', 'ItemRepo']);
    connections.stop('test-area');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(state.opens).toBe(1);
    expect(connections.list()).toEqual([connection]);
  });

  it('[46.1.6] a developer error of an optional connection stops the start', async () => {
    connections.markOptional('test-area', 'cache');
    const wrong = new DeveloperError('test.wrong-server');
    await expect(
      connections.open({
        area: 'test-area',
        name: 'cache',
        open: () => Promise.reject(wrong),
        unavailable: () => new TestUnavailableError(),
      }),
    ).rejects.toBe(wrong);
  });
});
