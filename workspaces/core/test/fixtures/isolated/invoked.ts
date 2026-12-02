import { asl, Fqn, Isolated, isolated, metricFactory } from '@leyyo/core';

const calls = metricFactory.createCounter({
  name: 'isolated_test_invoked_total',
  help: 'Measurements of the invoked class, sent in batches',
  labelNames: [],
});

/** What the invoker of the tests answers: what it was given, as the worker saw it. */
export interface Invocation {
  readonly cls: string;
  readonly method: string;
  readonly args: readonly unknown[];
  readonly isWorker: boolean;
  readonly correlationId: string;
  readonly result: number;
}

// An area defines its invoker when its package is imported; the module of the class imports it.
isolated.$leyyo.defineInvoker('isolated-test.invoke', async (cls, method, args) => {
  const instance = new (cls as new () => Invoked)();
  const [n] = args as [number];
  for (let i = 0; i < 50; i++) {
    calls.inc({});
  }
  return {
    cls: cls.name,
    method,
    args: [...args],
    isWorker: isolated.isWorker,
    correlationId: asl.correlationId ?? '',
    result: await instance.double(n),
  } satisfies Invocation;
});

/** A class the tests run through an invoker of an area. */
@Isolated()
@Fqn('isolated-test.Invoked')
export class Invoked {
  /** Twice `n`. */
  double(n: number): Promise<number> {
    return Promise.resolve(n * 2);
  }
}
