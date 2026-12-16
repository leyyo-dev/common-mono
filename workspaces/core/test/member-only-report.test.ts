import { afterEach, describe, onTestFinished, test } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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

/** Starts and stops an application on the global registry with debug lines; its lines. */
async function startLines(): Promise<readonly { message: string; fields?: unknown }[]> {
  const lines = logger.$testCapture();
  config.useSources(testTool.source({ LOG_LEVEL: 'debug' }, 'env'));
  const lifecycle = new Lifecycle({ container: new Container(), registry });
  await lifecycle.start();
  await lifecycle.stop();
  return lines.filter((l) => l.message === 'member-only classes not known at start');
}

describe('the records of member-only classes at start', () => {
  test('[common-t1958] the classes a manifest names with a member @Deprecated that the start never linked are one debug line', async () => {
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
    const found = await startLines();
    assert.equal(found.length, 1);
    testMatch.like(found[0], {
      fields: { count: 2, classes: ['NotMadeLegacy', 'OtherNotMade'] },
    });
  });

  test('[common-t1959] without a manifest, or with every named class linked, nothing is logged', async () => {
    appWith(undefined);
    assert.equal((await startLines()).length, 0);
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
    assert.equal((await startLines()).length, 0);
  });
});
