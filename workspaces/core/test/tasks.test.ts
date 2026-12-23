import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  asl,
  callHandler,
  DeveloperError,
  Injectable,
  OnBootstrap,
  OnReady,
  OnShutdown,
  logger,
  tasks,
  testResets,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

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

describe('tasks', () => {
  test('[common-t1044] a task has a dotted kebab-case name, once', async () => {
    tasks.define({ name: 'tasks-test.first', description: 'First', run: () => Promise.resolve() });
    assert.equal(tasks.find('tasks-test.first')?.description, 'First');
    assert.equal(
      (
        await failure(() => {
          tasks.define({ name: 'Bad', description: '', run: () => Promise.resolve() });
        })
      ).code,
      'leyyo.core.task.invalid-name',
    );
    assert.equal(
      (
        await failure(() => {
          tasks.define({ name: 'tasks-test.first', description: '', run: () => Promise.resolve() });
        })
      ).code,
      'leyyo.core.task.duplicate',
    );
  });

  test('[common-t1045] a run opens the bootstrap stage only, runs the task and shuts down', async () => {
    const steps: string[] = [];
    @Injectable()
    class Store {
      @OnBootstrap()
      open(): void {
        steps.push('bootstrap');
      }
      @OnReady()
      serve(): void {
        steps.push('ready');
      }
      @OnShutdown()
      close(): void {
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
    assert.equal(tasks.isTask, true);
    const lifecycle = testTool.lifecycle([Store]);
    await lifecycle.start();
    testMatch.same(steps, ['bootstrap', 'task --dry-run', 'shutdown']);
    assert.equal(lifecycle.state, 'shutdown');
  });

  test('[common-t1882] a task runs in a context of its own: kind task, named by the task', async () => {
    const seen: unknown[] = [];
    tasks.define({
      name: 'tasks-test.context',
      description: 'Context',
      run: () => {
        seen.push(asl.kind, callHandler.source);
        return Promise.resolve();
      },
    });
    tasks.$testRequest('tasks-test.context');
    await testTool.lifecycle([]).start();
    testMatch.same(seen, ['task', 'tasks-test.context']);
  });

  test('[common-t1046] an unknown task fails the start; list prints the tasks', async () => {
    tasks.define({
      name: 'tasks-test.listed',
      description: 'Listed',
      run: () => Promise.resolve(),
    });
    tasks.$testRequest('tasks-test.missing');
    const error = await failure(() => testTool.lifecycle([]).start());
    assert.equal(error.code, 'leyyo.core.task.unknown');
    assert.ok((error.params['known'] as readonly string[]).includes('tasks-test.listed'));
    const written = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    tasks.$testRequest('list');
    await testTool.lifecycle([]).start();
    assert.match(String(written.mock.calls[0]?.[0]), /tasks-test\.listed\s+Listed/);
  });

  test('[common-t2046] an application without commands never reads the arguments of the process', () => {
    tasks.define({
      name: 'tasks-test.by-argv',
      description: 'Named',
      run: () => Promise.resolve(),
    });
    const before = process.argv;
    onTestFinished(() => {
      process.argv = before;
    });
    process.argv = ['node', '/app/dist/main.js', 'tasks-test.by-argv'];
    assert.equal(tasks.requested, undefined);
    assert.equal(tasks.isTask, false);
    // With a command of the application, a task is run by its name too.
    tasks.define({
      name: 'by-argv',
      description: 'A command',
      isCommand: true,
      run: () => Promise.resolve(),
    });
    testMatch.like(tasks.requested, { name: 'tasks-test.by-argv', shouldExit: true, isArgv: true });
    process.argv = ['node', '/app/dist/main.js', '-h'];
    testMatch.like(tasks.requested, { name: 'help', args: [] });
    process.argv = ['node', '/app/dist/main.js'];
    assert.equal(tasks.requested, undefined);
  });

  test('[common-t1047] a failing task fails the start after shutting down', async () => {
    const steps: string[] = [];
    @Injectable()
    class Store {
      @OnShutdown()
      close(): void {
        steps.push('shutdown');
      }
      @OnBootstrap()
      open(): void {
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
    assert.equal((await failure(() => lifecycle.start())).code, 'tasks-test.broken');
    testMatch.same(steps, ['bootstrap', 'shutdown']);
    assert.equal(lifecycle.state, 'failed');
  });

  test('[common-t1048] a run that exits flushes the logger first, after a success and after a failure', async () => {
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
    testMatch.same(steps, ['flush', 'exit 0']);
    steps.length = 0;
    tasks.define({
      name: 'tasks-test.exits-failing',
      description: 'Fails and exits',
      run: () => Promise.reject(new DeveloperError('tasks-test.broken')),
    });
    tasks.$testRequest('tasks-test.exits-failing', [], true);
    await failure(() => testTool.lifecycle([]).start());
    testMatch.same(steps, ['flush', 'exit 1']);
  });

  test('[common-t1049] a flush that never ends cannot keep the process of a task alive', async () => {
    const steps: string[] = [];
    vi.spyOn(logger, 'flush').mockImplementation(() => new Promise<void>(() => undefined));
    vi.spyOn(process, 'exit').mockImplementation((code) => {
      steps.push(`exit ${String(code)}`);
      return undefined as never;
    });
    tasks.define({
      name: 'tasks-test.stuck',
      description: 'Stuck flush',
      run: () => Promise.resolve(),
    });
    tasks.$testRequest('tasks-test.stuck', [], true);
    const startedAt = Date.now();
    await testTool.lifecycle([], { stopTimeoutMs: 200 }).start();
    testMatch.same(steps, ['exit 0']);
    assert.ok(Date.now() - startedAt < 5_000);
  });
});
