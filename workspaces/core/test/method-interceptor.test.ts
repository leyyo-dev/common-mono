import { describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import { defineMethodInterceptor, Injectable, Container, registry } from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

const log: string[] = [];

const outerDef = defineMethodInterceptor<string>({
  fqn: 'com.test.mi.Outer',
  around: (call, next) => {
    log.push(`outer ${call.options} ${call.member}`);
    return next();
  },
});
const Outer = outerDef.factory((label: string) => outerDef.decorate(label));

const retryDef = defineMethodInterceptor<number>({
  fqn: 'com.test.mi.Retry',
  around: async (call, next) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await next();
      } catch (e) {
        log.push(`retry ${String(attempt)}`);
        if (attempt >= call.options) {
          throw e;
        }
      }
    }
  },
});
const Retry = retryDef.factory((times: number) => retryDef.decorate(times));

const doubleDef = defineMethodInterceptor({
  fqn: 'com.test.mi.Double',
  around: (call, next) => next(call.args.map((a) => (typeof a === 'number' ? a * 2 : a))),
});
const Double = doubleDef.factory(() => doubleDef.decorate());

const innerDef = defineMethodInterceptor({
  fqn: 'com.test.mi.AlwaysInner',
  after: [Outer],
  around: (_call, next) => {
    log.push('inner');
    return next();
  },
});
const AlwaysInner = innerDef.factory(() => innerDef.decorate());

describe('method interceptors', () => {
  test('[common-t863] wrap a method in their written order, the first outermost; next passes arguments', () => {
    class Calc {
      @Outer('a')
      @Double()
      add(x: number, y: number): number {
        log.push('add');
        return x + y;
      }
    }
    log.length = 0;
    assert.equal(new Calc().add(1, 2), 6);
    testMatch.same(log, ['outer a add', 'add']);
  });

  test('[common-t864] after puts an interceptor inside another whatever the written order', () => {
    class Svc {
      @AlwaysInner()
      @Outer('b')
      run(): string {
        log.push('run');
        return 'ok';
      }
    }
    log.length = 0;
    assert.equal(new Svc().run(), 'ok');
    testMatch.same(log, ['outer b run', 'inner', 'run']);
  });

  test('[common-t1703] the chain is planned once per class and method, not on every call', () => {
    class Counter {
      @Outer('c')
      count(): number {
        return 1;
      }
      @Outer('d')
      other(): number {
        return 2;
      }
    }
    const spy = vi.spyOn(registry, 'decoratorsOf');
    onTestFinished(() => {
      spy.mockRestore();
    });
    const plans = (): number =>
      spy.mock.calls.filter(
        ([cls, query]) => cls === Counter && query?.category === 'method-interceptor',
      ).length;
    const first = new Counter();
    first.count();
    first.count();
    new Counter().count();
    assert.equal(plans(), 1);
    first.other();
    first.other();
    assert.equal(plans(), 2);
  });

  test('[common-t865] an interceptor may call next again; this is the instance, also through the container', async () => {
    @Injectable()
    class Flaky {
      failures = 2;
      @Retry(3)
      async load(): Promise<string> {
        await Promise.resolve();
        if (this.failures-- > 0) {
          throw new Error('down');
        }
        return 'loaded';
      }
    }
    const container = new Container({ classes: [Flaky] });
    log.length = 0;
    assert.equal(await container.get(Flaky).load(), 'loaded');
    testMatch.same(log, ['retry 1', 'retry 2']);
    const once = new Flaky();
    once.failures = 5;
    await assert.rejects(once.load(), /down/);
  });

  test('[common-t1331] a method-interceptor decorator not made by defineMethodInterceptor is refused at definition', () => {
    assert.equal(
      testTool.codeOf(() =>
        registry.define({
          fqn: 'com.test.mi.Handmade',
          targets: ['method'],
          category: 'method-interceptor',
          replace: (_options, value) => value,
        }),
      ),
      'leyyo.core.method-interceptor.invalid',
    );
    assert.equal(registry.find('com.test.mi.Handmade'), undefined);
  });

  test('[common-t1607] a method interceptor on a static method is refused as the class is defined', () => {
    // The abuse: a static @Retry(3) or @Transactional() would run unwrapped, silently.
    assert.equal(
      testTool.codeOf(() => {
        class Batch {
          size = 10;

          @Retry(3)
          static async load(): Promise<string> {
            await Promise.resolve();
            return 'x';
          }
        }
        return Batch;
      }),
      'leyyo.core.method-interceptor.static',
    );
    assert.equal(
      testTool.codeOf(() => {
        class Tools {
          scale = 1;

          @Outer('s')
          @Double()
          static add(x: number): number {
            return x;
          }
        }
        return Tools;
      }),
      'leyyo.core.method-interceptor.static',
    );
  });
});
