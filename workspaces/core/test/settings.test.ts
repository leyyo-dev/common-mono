import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ConfigLoadError,
  DeveloperError,
  Field,
  OtaRejectedError,
  OtaRolledBackError,
  packageAssets,
  packageGuard,
  Settings,
  settings,
} from '@leyyo/core';

@Settings('test.settings.WorkerSettings')
class WorkerSettings {
  @Field('integer') batchSize = 500;
  @Field('integer') pauseMs = 0;
  @Field('string[]') topics: string[] = ['a'];
  @Field('Record<string, integer>') limits: Record<string, number> = { read: 10, write: 5 };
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

describe('[30.1] layers', () => {
  it('[30.1.1] without files every field has its default in code', () => {
    expect(settings.get(WorkerSettings)).toEqual({
      batchSize: 500,
      pauseMs: 0,
      topics: ['a'],
      limits: { read: 10, write: 5 },
    });
    expect(Object.isFrozen(settings.get(WorkerSettings))).toBe(true);
  });

  it('[30.1.2] the package file, then the application file; objects merge, lists replace', () => {
    write('package', {
      'test.settings.WorkerSettings': { batchSize: 200, topics: ['b', 'c'], limits: { read: 20 } },
      'test.settings.Unknown': { x: 1 },
    });
    write('app', { 'test.settings.WorkerSettings': { batchSize: 100, limits: { write: 1 } } });
    expect(settings.load()).toEqual(['settings test.settings.Unknown matches no @Settings class']);
    expect(settings.get(WorkerSettings)).toEqual({
      batchSize: 100,
      pauseMs: 0,
      topics: ['b', 'c'],
      limits: { read: 20, write: 1 },
    });
  });

  it('[30.1.3] a value that does not fit fails the load with its key', () => {
    write('app', { 'test.settings.WorkerSettings': { batchSize: 'many' } });
    const error = (() => {
      try {
        settings.load();
        return undefined;
      } catch (e) {
        return e;
      }
    })();
    expect(error).toBeInstanceOf(ConfigLoadError);
    expect((error as ConfigLoadError).items[0]?.params['key']).toBe(
      'test.settings.WorkerSettings.batchSize',
    );
  });

  it('[30.1.4] a settings server wins over the files', async () => {
    write('app', { 'test.settings.WorkerSettings': { batchSize: 100 } });
    settings.load();
    settings.useRemote({
      name: 'server',
      load: () => Promise.resolve({ 'test.settings.WorkerSettings': { batchSize: 50 } }),
    });
    await settings.loadRemote();
    expect(settings.get(WorkerSettings).batchSize).toBe(50);
    expect(settings.audit.at(-1)).toMatchObject({
      actor: 'remote',
      changes: { batchSize: { from: 100, to: 50 } },
      outcome: 'applied',
    });
  });
});

describe('[30.2] changes', () => {
  it('[30.2.1] OTA changes fields, tells the listeners and leaves an audit entry', async () => {
    settings.load();
    const seen: unknown[] = [];
    const stop = settings.onChange(WorkerSettings, (next, previous) => {
      seen.push([(previous as WorkerSettings).batchSize, (next as WorkerSettings).batchSize]);
    });
    await settings.ota.apply(
      { 'test.settings.WorkerSettings': { batchSize: 300 } },
      { actor: 'ops', reason: 'load test' },
    );
    expect(settings.get(WorkerSettings).batchSize).toBe(300);
    expect(seen).toEqual([[500, 300]]);
    expect(settings.audit.at(-1)).toMatchObject({ actor: 'ops', reason: 'load test' });
    stop();
  });

  it('[30.2.2] OTA refuses unknown sections, unknown fields and values that do not fit', async () => {
    settings.load();
    await expect(
      settings.ota.apply({ 'test.settings.Nope': { a: 1 } }, { actor: 'ops' }),
    ).rejects.toThrow(OtaRejectedError);
    await expect(
      settings.ota.apply({ 'test.settings.WorkerSettings': { nope: 1 } }, { actor: 'ops' }),
    ).rejects.toThrow(OtaRejectedError);
    await expect(
      settings.ota.apply({ 'test.settings.WorkerSettings': { batchSize: 'x' } }, { actor: 'ops' }),
    ).rejects.toThrow(OtaRejectedError);
    expect(settings.get(WorkerSettings).batchSize).toBe(500);
  });

  it('[30.2.3] a failing listener rolls the change back', async () => {
    settings.load();
    settings.onChange(WorkerSettings, (next) => {
      if ((next as WorkerSettings).batchSize === 1) {
        throw new DeveloperError('test.refused', 'refused', {});
      }
    });
    await expect(
      settings.ota.apply({ 'test.settings.WorkerSettings': { batchSize: 1 } }, { actor: 'ops' }),
    ).rejects.toThrow(OtaRolledBackError);
    expect(settings.get(WorkerSettings).batchSize).toBe(500);
    expect(settings.audit.at(-1)?.outcome).toBe('rolled-back');
  });

  it('[30.2.4] a changed file is applied while watching', async () => {
    write('app', { 'test.settings.WorkerSettings': { batchSize: 100 } });
    settings.load();
    const stop = settings.watch();
    // The file watcher needs a moment before it sees changes, more under a loaded test run.
    await new Promise((resolve) => setTimeout(resolve, 100));
    write('app', { 'test.settings.WorkerSettings': { batchSize: 70 } });
    for (
      let waited = 0;
      waited < 3000 && settings.get(WorkerSettings).batchSize !== 70;
      waited += 50
    ) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    stop();
    expect(settings.get(WorkerSettings).batchSize).toBe(70);
    expect(settings.audit.at(-1)?.actor).toBe('file');
  });
});

describe('[30.3] rules', () => {
  it('[30.3.1] a class without @Settings is a developer error', () => {
    class Plain {
      readonly size = 1;
    }
    expect(() => settings.get(Plain)).toThrow(DeveloperError);
  });

  it('[30.3.2] every field has a default in code', () => {
    @Settings('test.settings.NoDefault')
    class NoDefault {
      @Field('integer') size!: number;
    }
    expect(() => settings.get(NoDefault)).toThrow(
      expect.objectContaining({ code: 'leyyo.core.settings.no-default' }) as Error,
    );
  });
});
