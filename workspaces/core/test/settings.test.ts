import { afterEach, beforeEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ConfigLoadError,
  DeveloperError,
  Field,
  packageAssets,
  packageGuard,
  Settings,
  settings,
} from '@leyyo/core';

@Settings('test.settings.WorkerSettings')
class WorkerSettings {
  @Field('leyyo.core.Integer')
  batchSize = 500;
  @Field('leyyo.core.Integer')
  pauseMs = 0;
  @Field('string[]')
  topics: string[] = ['a'];
  @Field('Record<string, leyyo.core.Integer>')
  limits: Record<string, number> = {
    read: 10,
    write: 5,
  };
}

let root = '';

function write(where: 'package' | 'app', value: unknown): void {
  const dir = join(root, where, 'assets', 'settings');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'default.json'), JSON.stringify(value));
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'leyyo-settings-'));
  packageGuard.register('@test/worker', pathToFileURL(join(root, 'package', 'guard.js')).href);
  packageAssets.useAppDir(join(root, 'app', 'assets'));
});

afterEach(() => {
  settings.$testReset();
  packageAssets.$testReset();
  packageGuard.$testReset('@test/worker');
  rmSync(root, { recursive: true, force: true });
});

describe('layers', () => {
  test('[common-t1008] without files every field has its default in code', () => {
    testMatch.same(settings.get(WorkerSettings), {
      batchSize: 500,
      pauseMs: 0,
      topics: ['a'],
      limits: { read: 10, write: 5 },
    });
    assert.equal(Object.isFrozen(settings.get(WorkerSettings)), true);
  });

  test('[common-t1009] the package file, then the application file; objects merge, lists replace', () => {
    write('package', {
      'test.settings.WorkerSettings': { batchSize: 200, topics: ['b', 'c'], limits: { read: 20 } },
      'test.settings.Unknown': { x: 1 },
    });
    write('app', { 'test.settings.WorkerSettings': { batchSize: 100, limits: { write: 1 } } });
    testMatch.same(settings.load(), ['settings test.settings.Unknown matches no @Settings class']);
    testMatch.same(settings.get(WorkerSettings), {
      batchSize: 100,
      pauseMs: 0,
      topics: ['b', 'c'],
      limits: { read: 20, write: 1 },
    });
  });

  test('[common-t1010] a value that does not fit fails the load with its key', () => {
    write('app', { 'test.settings.WorkerSettings': { batchSize: 'many' } });
    const error = (() => {
      try {
        settings.load();
        return undefined;
      } catch (e) {
        return e;
      }
    })();
    assert.ok(error instanceof ConfigLoadError);
    assert.equal(error.items[0]?.params['key'], 'test.settings.WorkerSettings.batchSize');
  });

  test('[common-t1011] values given to the load win over the files', () => {
    write('app', { 'test.settings.WorkerSettings': { batchSize: 100, pauseMs: 3 } });
    settings.load({ values: { 'test.settings.WorkerSettings': { batchSize: 50 } } });
    testMatch.like(settings.get(WorkerSettings), { batchSize: 50, pauseMs: 3 });
  });
  test('[common-t1012] an FQN of the values of the load that no class has is a warning, like in a file', () => {
    testMatch.same(settings.load({ values: { 'test.settings.WorkerSetings': { batchSize: 9 } } }), [
      'settings test.settings.WorkerSetings matches no @Settings class',
    ]);
  });
  test('[common-t2025] a value set in a test before the first read stays', () => {
    assert.equal(settings.isLoaded, false);
    settings.$testSet(WorkerSettings, { batchSize: 7 });
    assert.equal(settings.get(WorkerSettings).batchSize, 7);
  });
});

describe('changes', () => {
  test('[common-t1013] a stage of a config package changes nothing until commit; undo puts it back', () => {
    settings.load();
    const access = settings.$leyyo.useChanges();
    assert.equal(access.openFields(WorkerSettings).size, 0);
    settings.onChange(WorkerSettings, 'batchSize');
    testMatch.same([...access.openFields(WorkerSettings)], ['batchSize']);
    const stage = access.stage('change', { 'test.settings.WorkerSettings': { batchSize: 300 } });
    assert.equal(settings.get(WorkerSettings).batchSize, 500);
    const undo = stage.commit();
    assert.equal(settings.get(WorkerSettings).batchSize, 300);
    undo();
    assert.equal(settings.get(WorkerSettings).batchSize, 500);
    assert.throws(
      () => access.stage('change', { 'test.settings.WorkerSettings': { batchSize: 'x' } }),
      ConfigLoadError,
    );
  });

  test('[common-t1014] a section defined after the load and never read is staged with its current values', () => {
    settings.load();
    @Settings('test.settings.LateSettings')
    class LateSettings {
      @Field('leyyo.core.Integer')
      size = 5;
    }
    settings.onChange(LateSettings, 'size');
    const stage = settings.$leyyo
      .useChanges()
      .stage('change', { 'test.settings.LateSettings': { size: 8 } });
    testMatch.same(
      stage.sections.map((s) => ({ previous: s.previous, next: s.next })),
      [{ previous: { size: 5 }, next: { size: 8 } }],
    );
    stage.commit();
    assert.equal(settings.get(LateSettings).size, 8);
  });
});

describe('rules', () => {
  test('[common-t1015] a class without @Settings is a developer error', () => {
    class Plain {
      readonly size = 1;
    }
    assert.throws(() => settings.get(Plain), DeveloperError);
  });

  test('[common-t1016] every field has a default in code', () => {
    @Settings('test.settings.NoDefault')
    class NoDefault {
      @Field('leyyo.core.Integer')
      size!: number;
    }
    assert.throws(
      () => settings.get(NoDefault),
      testMatch.error({ code: 'leyyo.core.settings.no-default' }),
    );
  });
});
