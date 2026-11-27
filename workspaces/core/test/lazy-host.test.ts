import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  defineUnit,
  DeveloperError,
  Fqn,
  lazyEntry,
  lazyHost,
  type AnyClass,
  type LazyHostErrors,
} from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

/** The area's errors, keyed as an area would key them. */
const errors: LazyHostErrors = {
  invalid: (fqn) => new DeveloperError('unit-test.lazy.invalid', `Invalid FQN ${fqn}`, { fqn }),
  unlisted: (fqn) => new DeveloperError('unit-test.lazy.unlisted', `No unit lists ${fqn}`, { fqn }),
  loadFailed: (cause, fqn) =>
    DeveloperError.from(cause, `${fqn} could not be loaded`, {
      $code: 'unit-test.lazy.load-failed',
      fqn,
    }),
};

interface CountedUnit {
  readonly fqn: string;
  /** How many times the unit's entry was imported. */
  imports: number;
  /** Whether the next import fails, as a missing module would. */
  isBroken: boolean;
}

let sequence = 0;

/** A unit whose entry defines a class under a new FQN when imported, counting the imports. */
const countedUnit = (): CountedUnit => {
  sequence++;
  const fqn = `unit-test.lazy-host.Handler${String(sequence)}`;
  const unit: CountedUnit = { fqn, imports: 0, isBroken: false };
  defineUnit(`unit-test.lazy-host.Unit${String(sequence)}`, {
    entries: {
      [fqn]: async () => {
        unit.imports++;
        // A real import resolves later; concurrent first uses meet while it is pending.
        await testTool.settle(5);
        if (unit.isBroken) {
          throw new Error('Cannot find module ./handler.ts');
        }
        @Fqn(fqn)
        class Handler {}
        return Handler;
      },
    },
  });
  return unit;
};

const codeOf = (e: unknown): string | undefined =>
  e instanceof DeveloperError ? e.code : undefined;

describe('lazy host', () => {
  test('[common-t1504] a declaration is checked where it is made and at the start, importing nothing', () => {
    assert.equal(
      codeOf(testTool.errorOf(() => lazyHost('not a fqn', { errors, prepare: (t) => t }))),
      'unit-test.lazy.invalid',
    );
    const unit = countedUnit();
    const byFqn = lazyHost(unit.fqn, { errors, prepare: (t) => t });
    const byEntry = lazyHost(lazyEntry<object>(unit.fqn), { errors, prepare: (t) => t });
    assert.equal(byFqn.fqn, unit.fqn);
    assert.equal(byEntry.fqn, unit.fqn);
    byFqn.check();
    assert.equal(byFqn.isLoaded, false);
    assert.equal(byFqn.loaded, undefined);

    const typo = lazyHost('unit-test.lazy-host.Typo', { errors, prepare: (t) => t });
    assert.equal(
      codeOf(
        testTool.errorOf(() => {
          typo.check();
        }),
      ),
      'unit-test.lazy.unlisted',
    );
    assert.equal(unit.imports, 0);
  });

  test('[common-t1505] concurrent first uses share one load, and later uses get its result', async () => {
    const unit = countedUnit();
    let prepared = 0;
    const loads: number[] = [];
    const host = lazyHost<{ readonly cls: AnyClass }>(unit.fqn, {
      errors,
      prepare: (target) => {
        prepared++;
        return { cls: target as AnyClass };
      },
      onLoaded: (_loaded, loadMs) => loads.push(loadMs),
    });
    const [first, second, third] = await Promise.all([host.load(), host.load(), host.load()]);
    assert.equal(first, second);
    assert.equal(second, third);
    assert.equal(first.cls.name, 'Handler');
    assert.equal(await host.load(), first);
    assert.equal(host.isLoaded, true);
    assert.equal(host.loaded, first);
    assert.equal(unit.imports, 1);
    assert.equal(prepared, 1);
    assert.equal(loads.length, 1);
  });

  test('[common-t1506] a failed load reaches the caller and the next use loads again', async () => {
    const unit = countedUnit();
    unit.isBroken = true;
    let isRefused = true;
    const host = lazyHost(unit.fqn, {
      errors,
      prepare: (target) => {
        if (isRefused) {
          throw new DeveloperError('unit-test.lazy.not-a-handler', 'Not a handler', {});
        }
        return target;
      },
    });
    const failures = await Promise.all([
      testTool.rejectionOf(host.load()),
      testTool.rejectionOf(host.load()),
    ]);
    assert.deepEqual(failures.map(codeOf), [
      'unit-test.lazy.load-failed',
      'unit-test.lazy.load-failed',
    ]);
    assert.equal(failures[0], failures[1]);
    assert.equal(host.isLoaded, false);

    // The import works now; the area's own check of the class still refuses it, as it is.
    unit.isBroken = false;
    assert.equal(codeOf(await testTool.rejectionOf(host.load())), 'unit-test.lazy.not-a-handler');
    assert.equal(host.isLoaded, false);

    isRefused = false;
    assert.equal(typeof (await host.load()), 'function');
    assert.equal(host.isLoaded, true);
    assert.equal(unit.imports, 2);
  });
});
