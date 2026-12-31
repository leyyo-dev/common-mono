import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import {
  Container,
  DeveloperError,
  Injectable,
  Lifecycle,
  lifecycleExtensions,
  logger,
  OnShutdown,
  Registry,
} from '@leyyo/core';

afterEach(() => {
  logger.$testReset();
});

describe('lifecycle extensions', () => {
  test('[common-t611] bootstrap before the container, attach after the bootstrap hooks, detach at stop; one name is added once', async () => {
    const calls: string[] = [];
    const extension = {
      name: 'test.extensions.Probe',
      bootstrap: () => {
        calls.push('bootstrap');
        return Promise.resolve();
      },
      attach: (container: Container) => {
        calls.push(`attach ${String(container instanceof Container)}`);
        return () => {
          calls.push('detach');
        };
      },
    };
    lifecycleExtensions.add(extension);
    lifecycleExtensions.add(extension);
    assert.equal(lifecycleExtensions.list().filter((e) => e.name === extension.name).length, 1);
    const lifecycle = new Lifecycle({
      container: new Container({ classes: [] }),
      registry: new Registry(),
    });
    await lifecycle.start();
    await lifecycle.stop();
    testMatch.same(calls, ['bootstrap', 'attach true', 'detach']);
  });

  test('[common-t2330] an extension with isFirst comes before those added earlier', () => {
    const attach = (): (() => void) => () => undefined;
    lifecycleExtensions.add({ name: 'test.extensions.Plain', attach });
    lifecycleExtensions.add({ name: 'test.extensions.First', isFirst: true, attach });
    const names = lifecycleExtensions.list().map((e) => e.name);
    assert.ok(names.indexOf('test.extensions.First') < names.indexOf('test.extensions.Plain'));
    lifecycleExtensions.add({ name: 'test.extensions.First', attach });
  });

  test('[common-t612] a detach that throws is logged; the stop still runs the shutdown hooks and ends', async () => {
    let isBroken = true;
    lifecycleExtensions.add({
      name: 'test.extensions.Broken',
      attach: () => () => {
        if (isBroken) {
          isBroken = false;
          throw new DeveloperError('test.extensions.detach-broken');
        }
      },
    });
    const records = logger.$testCapture();
    const steps: string[] = [];
    @Injectable()
    class Store {
      @OnShutdown()
      close(): void {
        steps.push('shutdown');
      }
    }
    const lifecycle = new Lifecycle({
      container: new Container({ classes: [Store] }),
      registry: new Registry(),
    });
    await lifecycle.start();
    await lifecycle.stop();
    assert.equal(lifecycle.state, 'shutdown');
    testMatch.same(steps, ['shutdown']);
    assert.equal(
      records.some((r) => r.message === 'listener detach failed'),
      true,
    );
  });
});
