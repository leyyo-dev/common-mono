import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Container,
  defineLocalEvent,
  DeveloperError,
  Injectable,
  Lifecycle,
  localEvents,
  OnLocalEvent,
  OnReady,
  Registry,
  runInScope,
  asl,
} from '@leyyo/core';

const CHANGED = defineLocalEvent<{ names: string[] }>('leyyo.test.catalog-changed');

afterEach(() => {
  localEvents.$testReset();
});

describe('[41.1] local events', () => {
  it('[41.1.1] every listener gets the data; a removed one does not', async () => {
    const seen: string[] = [];
    localEvents.on(CHANGED, (d) => {
      seen.push(`a:${d.names.join(',')}`);
    });
    const stop = localEvents.on(CHANGED, async (d) => {
      await Promise.resolve();
      seen.push(`b:${d.names.join(',')}`);
    });
    expect(localEvents.count(CHANGED)).toBe(2);
    await localEvents.emit(CHANGED, { names: ['x'] });
    stop();
    await localEvents.emit(CHANGED, { names: ['y'] });
    expect(seen).toEqual(['a:x', 'b:x', 'a:y']);
    expect(localEvents.count(CHANGED)).toBe(1);
  });

  it('[41.1.2] a failing listener is logged and the others go on; emit never rejects', async () => {
    const seen: string[] = [];
    localEvents.on(CHANGED, () => {
      throw new Error('broken');
    });
    localEvents.on(CHANGED, () => {
      seen.push('ok');
    });
    await expect(localEvents.emit(CHANGED, { names: [] })).resolves.toBeUndefined();
    expect(seen).toEqual(['ok']);
    await localEvents.emit(defineLocalEvent('leyyo.test.nobody-listens'), {});
  });

  it('[41.1.3] listeners run in the context of the caller', async () => {
    const kinds: string[] = [];
    localEvents.on(CHANGED, () => {
      kinds.push(asl.kind ?? '');
    });
    await runInScope('test', () => localEvents.emit(CHANGED, { names: [] }));
    expect(kinds).toEqual(['test']);
  });

  it('[41.1.4] a name that is not dotted kebab-case is a developer error', () => {
    for (const name of ['changed', 'Leyyo.test.changed', 'leyyo.test.Changed', 'leyyo..x']) {
      expect(() => defineLocalEvent(name), name).toThrow(DeveloperError);
    }
  });
});

describe('[41.2] @OnLocalEvent', () => {
  it('[41.2.1] the lifecycle attaches the methods before the ready hooks and removes them at stop', async () => {
    const seen: string[] = [];
    @Injectable()
    class TextCache {
      @OnLocalEvent(CHANGED) clear(data: { names: string[] }): void {
        seen.push(`clear:${data.names.join(',')}`);
      }
    }
    @Injectable()
    class Hub {
      @OnReady() async start(): Promise<void> {
        await localEvents.emit(CHANGED, { names: ['at-ready'] });
      }
    }
    const lifecycle = new Lifecycle({
      container: new Container({ classes: [TextCache, Hub] }),
      registry: new Registry(),
    });
    await lifecycle.start();
    await localEvents.emit(CHANGED, { names: ['running'] });
    await lifecycle.stop();
    await localEvents.emit(CHANGED, { names: ['stopped'] });
    expect(seen).toEqual(['clear:at-ready', 'clear:running']);
  });

  it('[41.2.2] only a public instance method listens', () => {
    const call = vi.fn(() => {
      @Injectable()
      class Bad {
        @OnLocalEvent(CHANGED) static clear(): void {
          throw new Error('never called');
        }
      }
      return Bad;
    });
    expect(call).toThrow(DeveloperError);
  });
});
