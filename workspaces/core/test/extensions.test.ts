import { describe, expect, it } from 'vitest';
import { Container, Lifecycle, lifecycleExtensions, Registry } from '@leyyo/core';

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
});
