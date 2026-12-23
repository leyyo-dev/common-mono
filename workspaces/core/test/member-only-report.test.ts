import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import fs, { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import {
  config,
  Container,
  Deprecated,
  Field,
  Lifecycle,
  logger,
  memberOnlyReport,
  packageAssets,
  registry,
  testResets,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

// A file of its own: the start runs on the global registry, which must hold no class of other
// tests that fails a start's check.

afterEach(async () => {
  registry.$testUnlock();
  await testResets.$testRun();
});

/** An application folder with a manifest of `deprecations` (none when undefined); its assets used. */
function appWith(deprecations: readonly object[] | undefined): void {
  const dir = mkdtempSync(join(tmpdir(), 'leyyo-member-only-'));
  onTestFinished(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'member-only-app' }));
  mkdirSync(join(dir, 'dist', 'assets'), { recursive: true });
  if (deprecations !== undefined) {
    writeFileSync(
      join(dir, 'dist', 'leyyo.manifest.json'),
      JSON.stringify({ version: 1, deprecations }),
    );
  }
  packageAssets.useAppDir(join(dir, 'dist', 'assets'));
}

const MESSAGE = 'member-only classes not linked';

/** The lines the report writes when the application calls it. */
function reportLines(): readonly { level: string; message: string; fields?: unknown }[] {
  const lines = logger.$testCapture();
  memberOnlyReport.log();
  return lines.filter((l) => l.message === MESSAGE);
}

describe('the records of member-only classes, when the application asks', () => {
  test('[common-t1958] memberOnlyReport.log() writes the classes a manifest names with a member @Deprecated that were never linked as one info line', () => {
    class MadeLegacy {
      @Deprecated({ since: '2.7', removeIn: '3.0' })
      old(): string {
        return 'old';
      }
    }
    class NotMadeLegacy {
      @Deprecated({ since: '2.7', removeIn: '3.0' })
      old(): string {
        return 'old';
      }
    }
    class OtherNotMade {
      @Deprecated({ since: '2.7', removeIn: '3.0' })
      @Field('string')
      title = '';
    }
    assert.equal(new MadeLegacy().old(), 'old');
    assert.equal([NotMadeLegacy, OtherNotMade].length, 2);
    const item = { since: '2.7', removeIn: '3.0', file: 'src/x.ts', line: 1, isDecorated: true };
    appWith([
      { ...item, fqn: 'MadeLegacy.old', kind: 'method' },
      { ...item, fqn: 'NotMadeLegacy.old', kind: 'method' },
      { ...item, fqn: 'OtherNotMade.title', kind: 'field' },
      // Only the JSDoc tag: no decorator to link the class.
      { ...item, fqn: 'TaggedOnly.old', kind: 'method', isDecorated: false },
      // A class marked itself has a class decorator.
      { ...item, fqn: 'ClassLevel', kind: 'class' },
    ]);
    const found = reportLines();
    assert.equal(found.length, 1);
    testMatch.like(found[0], {
      level: 'info',
      fields: { count: 2, classes: ['NotMadeLegacy', 'OtherNotMade'] },
    });
  });

  test('[common-t1959] without a manifest, or with every named class linked, memberOnlyReport.log() writes nothing', () => {
    appWith(undefined);
    assert.equal(reportLines().length, 0);
    class Linked {
      @Deprecated({ since: '2.7', removeIn: '3.0' })
      old(): string {
        return 'old';
      }
    }
    assert.equal(new Linked().old(), 'old');
    appWith([
      {
        fqn: 'Linked.old',
        kind: 'method',
        since: '2.7',
        removeIn: '3.0',
        file: 'src/x.ts',
        line: 1,
        isDecorated: true,
      },
    ]);
    assert.equal(reportLines().length, 0);
  });

  test('[common-t2085] the start reads no manifest and writes no line for the report, also with debug on; the call of the application does', async () => {
    class NeverMade {
      @Deprecated({ since: '2.7', removeIn: '3.0' })
      old(): string {
        return 'old';
      }
    }
    assert.equal([NeverMade].length, 1);
    appWith([
      {
        fqn: 'NeverMade.old',
        kind: 'method',
        since: '2.7',
        removeIn: '3.0',
        file: 'src/x.ts',
        line: 1,
        isDecorated: true,
      },
    ]);
    const touched: string[] = [];
    const note = (file: unknown): void => {
      if (String(file).endsWith('leyyo.manifest.json')) {
        touched.push(String(file));
      }
    };
    const realExists = fs.existsSync;
    const realRead = fs.readFileSync;
    const exists = vi.spyOn(fs, 'existsSync').mockImplementation((file) => {
      note(file);
      return realExists(file);
    });
    const read = vi
      .spyOn(fs, 'readFileSync')
      .mockImplementation((...args: Parameters<typeof fs.readFileSync>) => {
        note(args[0]);
        return realRead(...args);
      });
    syncBuiltinESMExports();
    onTestFinished(() => {
      exists.mockRestore();
      read.mockRestore();
      syncBuiltinESMExports();
    });
    const lines = logger.$testCapture();
    config.useSources(testTool.source({ LOG_LEVEL: 'debug' }, 'env'));
    const lifecycle = new Lifecycle({ container: new Container(), registry });
    await lifecycle.start();
    assert.deepEqual(touched, []);
    assert.equal(lines.filter((l) => l.logger === 'leyyo.core.MemberOnlyReport').length, 0);
    memberOnlyReport.log();
    // The manifests were looked for and read: the probe sees the reads the start did not make.
    assert.ok(touched.length >= 2);
    await lifecycle.stop();
    const found = lines.filter((l) => l.message === MESSAGE);
    assert.equal(found.length, 1);
    testMatch.like(found[0], { fields: { count: 1, classes: ['NeverMade'] } });
  });
});
