import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Container,
  DeveloperError,
  Injectable,
  Lifecycle,
  OnBootstrap,
  OnReady,
  OnShutdown,
  Registry,
  tasks,
  testResets,
  type AnyClass,
} from '@leyyo/core';

afterEach(async () => {
  vi.restoreAllMocks();
  await testResets.$testRun();
});

/** A lifecycle over a container that sees only `classes`, with a registry of its own. */
function lifecycleOf(classes: readonly AnyClass[]): Lifecycle {
  return new Lifecycle({ container: new Container({ classes }), registry: new Registry() });
}

/** The developer error `work` fails with. */
async function failure(work: () => unknown): Promise<DeveloperError> {
  try {
    await work();
  } catch (e) {
    if (e instanceof DeveloperError) {
      return e;
    }
  }
  throw new DeveloperError('test.nothing-thrown');
}

describe('[47.1] tasks', () => {
  it('[47.1.1] a task has a dotted kebab-case name, once', async () => {
    tasks.define({ name: 'tasks-test.first', description: 'First', run: () => Promise.resolve() });
    expect(tasks.find('tasks-test.first')?.description).toBe('First');
    expect(
      (
        await failure(() => {
          tasks.define({ name: 'Bad', description: '', run: () => Promise.resolve() });
        })
      ).code,
    ).toBe('leyyo.core.task.invalid-name');
    expect(
      (
        await failure(() => {
          tasks.define({ name: 'tasks-test.first', description: '', run: () => Promise.resolve() });
        })
      ).code,
    ).toBe('leyyo.core.task.duplicate');
  });

  it('[47.1.2] a run opens the bootstrap stage only, runs the task and shuts down', async () => {
    const steps: string[] = [];
    @Injectable()
    class Store {
      @OnBootstrap() open(): void {
        steps.push('bootstrap');
      }
      @OnReady() serve(): void {
        steps.push('ready');
      }
      @OnShutdown() close(): void {
        steps.push('shutdown');
      }
    }
    tasks.define({
      name: 'tasks-test.run',
      description: 'Runs',
      run: (args) => {
        steps.push(`task ${args.join(' ')}`);
        return Promise.resolve();
      },
    });
    tasks.$testRequest('tasks-test.run', ['--dry-run']);
    expect(tasks.isTask).toBe(true);
    const lifecycle = lifecycleOf([Store]);
    await lifecycle.start();
    expect(steps).toEqual(['bootstrap', 'task --dry-run', 'shutdown']);
    expect(lifecycle.state).toBe('shutdown');
  });

  it('[47.1.3] an unknown task fails the start; list prints the tasks', async () => {
    tasks.define({
      name: 'tasks-test.listed',
      description: 'Listed',
      run: () => Promise.resolve(),
    });
    tasks.$testRequest('tasks-test.missing');
    const error = await failure(() => lifecycleOf([]).start());
    expect(error.code).toBe('leyyo.core.task.unknown');
    expect(error.params['known']).toContain('tasks-test.listed');
    const written = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    tasks.$testRequest('list');
    await lifecycleOf([]).start();
    expect(String(written.mock.calls[0]?.[0])).toMatch(/tasks-test\.listed\s+Listed/);
  });

  it('[47.1.4] a failing task fails the start after shutting down', async () => {
    const steps: string[] = [];
    @Injectable()
    class Store {
      @OnShutdown() close(): void {
        steps.push('shutdown');
      }
      @OnBootstrap() open(): void {
        steps.push('bootstrap');
      }
    }
    tasks.define({
      name: 'tasks-test.fails',
      description: 'Fails',
      run: () => Promise.reject(new DeveloperError('tasks-test.broken')),
    });
    tasks.$testRequest('tasks-test.fails');
    const lifecycle = lifecycleOf([Store]);
    expect((await failure(() => lifecycle.start())).code).toBe('tasks-test.broken');
    expect(steps).toEqual(['bootstrap', 'shutdown']);
    expect(lifecycle.state).toBe('failed');
  });
});
