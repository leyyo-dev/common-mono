import { afterEach, describe, expect, it } from 'vitest';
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

describe('[44.1] lifecycle extensions', () => {
  it('[44.1.1] bootstrap before the container, attach after the bootstrap hooks, detach at stop; one name is added once', async () => {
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
    expect(lifecycleExtensions.list().filter((e) => e.name === extension.name)).toHaveLength(1);
    const lifecycle = new Lifecycle({
      container: new Container({ classes: [] }),
      registry: new Registry(),
    });
    await lifecycle.start();
    await lifecycle.stop();
    expect(calls).toEqual(['bootstrap', 'attach true', 'detach']);
  });

  it('[44.1.2] a detach that throws is logged; the stop still runs the shutdown hooks and ends', async () => {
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
      @OnShutdown() close(): void {
        steps.push('shutdown');
      }
    }
    const lifecycle = new Lifecycle({
      container: new Container({ classes: [Store] }),
      registry: new Registry(),
    });
    await lifecycle.start();
    await lifecycle.stop();
    expect(lifecycle.state).toBe('shutdown');
    expect(steps).toEqual(['shutdown']);
    expect(records.some((r) => r.message === 'listener detach failed')).toBe(true);
  });
});
