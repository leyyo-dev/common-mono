import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import { config, DeveloperError, schemaSteps, tasks } from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

/** A step that records what it was asked. */
const step = (name: string, done: string[]) => ({
  name,
  plan: () => [`${name}_records: ix_${name}_records_id`],
  apply: () => {
    done.push(name);
    return Promise.resolve();
  },
});

afterEach(() => {
  schemaSteps.$testReset();
  tasks.$testReset();
  config.$testReset();
  vi.restoreAllMocks();
});

describe('schemaSteps', () => {
  test('[common-t1347] adds steps once each, by a kebab-case name', () => {
    schemaSteps.add(step('entity', []));
    schemaSteps.add(step('delayed', []));
    testMatch.same(
      schemaSteps.list().map((s) => s.name),
      ['entity', 'delayed'],
    );
    for (const name of ['entity', 'Bad Name']) {
      assert.throws(() => {
        schemaSteps.add(step(name, []));
      }, DeveloperError);
    }
  });

  test('[common-t1348] runs at start in development and test, by SCHEMA_ON_START, or by the setting of the step', () => {
    config.load({ sources: [testTool.source({ DEPLOY_ENV: 'production' })] });
    assert.equal(schemaSteps.isOnStart(), false);
    assert.equal(schemaSteps.isOnStart(true), true);
    config.$testReset();
    config.load({
      sources: [testTool.source({ DEPLOY_ENV: 'production', SCHEMA_ON_START: 'true' })],
    });
    assert.equal(schemaSteps.isOnStart(), true);
    assert.equal(schemaSteps.isOnStart(false), false);
    config.$testReset();
    config.load({ sources: [testTool.source({ DEPLOY_ENV: 'development' })] });
    assert.equal(schemaSteps.isOnStart(), true);
    // A run of `leyyo run` never makes the schema at start; the task does.
    tasks.$testRequest('core.schema');
    assert.equal(schemaSteps.isOnStart(), false);
  });

  test('[common-t1633] a process that states no environment counts as production: no schema at start', () => {
    const saved = { DEPLOY_ENV: process.env['DEPLOY_ENV'], NODE_ENV: process.env['NODE_ENV'] };
    onTestFinished(() => {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) {
          Reflect.deleteProperty(process.env, key);
        } else {
          process.env[key] = value;
        }
      }
    });
    // Vitest sets NODE_ENV=test: the process states an environment too.
    Reflect.deleteProperty(process.env, 'DEPLOY_ENV');
    Reflect.deleteProperty(process.env, 'NODE_ENV');
    config.load({ sources: [testTool.source({}, 'env')] });
    assert.equal(schemaSteps.isOnStart(), false);
    assert.equal(schemaSteps.isOnStart(true), true);
  });

  test('[common-t1349] the task runs every step or those named, and --dry-run prints the plans only', async () => {
    const written: string[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((text) => {
      written.push(String(text));
      return true;
    });
    const done: string[] = [];
    schemaSteps.add(step('entity', done));
    schemaSteps.add(step('delayed', done));
    await schemaSteps.run([]);
    testMatch.same(done, ['entity', 'delayed']);
    await schemaSteps.run(['--step', 'delayed']);
    testMatch.same(done, ['entity', 'delayed', 'delayed']);
    await schemaSteps.run(['--dry-run', '--step=entity']);
    testMatch.same(done, ['entity', 'delayed', 'delayed']);
    assert.ok(
      written
        .join('')
        .includes(
          'entity --dry-run: would run 1 statement\n  entity_records: ix_entity_records_id\n',
        ),
    );
    // A step with nothing to do says so (outbox-63).
    schemaSteps.add({ name: 'outbox', plan: () => [], apply: () => Promise.resolve() });
    await schemaSteps.run(['--dry-run', '--step', 'outbox']);
    assert.ok(written.join('').includes('outbox --dry-run: up to date\n'));
    for (const args of [['--step', 'nothing'], ['--force']]) {
      await assert.rejects(schemaSteps.run(args), DeveloperError);
    }
    assert.ok(tasks.find('core.schema') !== undefined);
  });
});
