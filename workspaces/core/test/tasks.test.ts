import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DeveloperError,
  Injectable,
  OnBootstrap,
  OnReady,
  OnShutdown,
  logger,
  tasks,
  testResets,
} from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

afterEach(async () => {
  vi.restoreAllMocks();
  await testResets.$testRun();
});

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
    const lifecycle = testTool.lifecycle([Store]);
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
    const error = await failure(() => testTool.lifecycle([]).start());
    expect(error.code).toBe('leyyo.core.task.unknown');
    expect(error.params['known']).toContain('tasks-test.listed');
    const written = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    tasks.$testRequest('list');
    await testTool.lifecycle([]).start();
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
    const lifecycle = testTool.lifecycle([Store]);
    expect((await failure(() => lifecycle.start())).code).toBe('tasks-test.broken');
    expect(steps).toEqual(['bootstrap', 'shutdown']);
    expect(lifecycle.state).toBe('failed');
  });

  it('[47.1.5] a run that exits flushes the logger first, after a success and after a failure', async () => {
    const steps: string[] = [];
    vi.spyOn(logger, 'flush').mockImplementation(() => {
      steps.push('flush');
      return Promise.resolve();
    });
    vi.spyOn(process, 'exit').mockImplementation((code) => {
      steps.push(`exit ${String(code)}`);
      return undefined as never;
    });
    tasks.define({ name: 'tasks-test.exits', description: 'Exits', run: () => Promise.resolve() });
    tasks.$testRequest('tasks-test.exits', [], true);
    await testTool.lifecycle([]).start();
    expect(steps).toEqual(['flush', 'exit 0']);
    steps.length = 0;
    tasks.define({
      name: 'tasks-test.exits-failing',
      description: 'Fails and exits',
      run: () => Promise.reject(new DeveloperError('tasks-test.broken')),
    });
    tasks.$testRequest('tasks-test.exits-failing', [], true);
    await failure(() => testTool.lifecycle([]).start());
    expect(steps).toEqual(['flush', 'exit 1']);
  });
});
