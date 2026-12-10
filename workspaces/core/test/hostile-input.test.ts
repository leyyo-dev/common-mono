import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  config,
  definePipe,
  Field,
  knownPii,
  logger,
  MultipleError,
  parseInput,
  Pii,
  TooManyIssuesError,
  TypeMismatchError,
  ValidationError,
} from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

afterEach(() => {
  logger.$testReset();
  config.$testReset();
  knownPii.$testReset();
});

/** `{ id: { id: … } }` or `[[[…]]]` nested `levels` deep, built without recursion. */
function nested(levels: number, wrap: (inner: unknown) => unknown, leaf: unknown): unknown {
  let value = leaf;
  for (let level = 0; level < levels; level++) {
    value = wrap(value);
  }
  return value;
}

class Patient {
  @Field('number')
  @Pii({ mask: 'full' })
  salary!: number;
  @Field('leyyo.core.PlainText')
  @Pii({ mask: 'full' })
  diagnosis!: string;
  @Field('unknown')
  meta: unknown;
}

describe('the log copy of hostile input', () => {
  test('[common-t1464] a body nested thousands of levels in an unknown field is refused, and its log copy keeps personal data masked', () => {
    const lines = logger.$testCapture();
    const body = {
      salary: 98_000,
      diagnosis: 'hiv',
      meta: nested(4_000, (inner) => [inner], 'leaf'),
    };
    // A caller's input that deep is refused (INPUT_MAX_DEPTH reaches unknown fields, nvl-t219);
    // a value this service made itself is not measured, so its log copy still has to hold.
    assert.throws(() => parseInput<Patient>(body, Patient), ValidationError);
    const patient = Object.assign(new Patient(), body);
    logger.info('patient read', { patient });
    const line = lines.find((l) => l.message === 'patient read');
    const text = JSON.stringify(line?.fields);
    assert.equal(text.includes('98000'), false);
    assert.equal(text.includes('hiv'), false);
    const fields = line?.fields as { patient: Record<string, unknown> };
    assert.equal(fields.patient['salary'], fields.patient['diagnosis']);
    assert.notEqual(fields.patient['diagnosis'], 'hiv');
  });

  test('[common-t1789] bytes and streams in an unknown field are leaves: not walked, kept as they are', () => {
    // 32 MiB: walked as an object it took about 300 ms and 260 MiB (`Object.values`).
    const bytes = new Uint8Array(32 * 1024 * 1024);
    const startedAt = performance.now();
    const read = parseInput<Patient>({ salary: 1, diagnosis: 'x', meta: bytes }, Patient);
    const tookMs = performance.now() - startedAt;
    assert.equal(read.meta, bytes);
    assert.ok(tookMs < 100, String(tookMs));
    // A stream's own fields are its state, not the caller's data: its depth is not measured.
    const stream = { pipe: () => undefined, state: nested(4_000, (inner) => [inner], 'leaf') };
    assert.equal(
      parseInput<Patient>({ salary: 1, diagnosis: 'x', meta: stream }, Patient).meta,
      stream,
    );
  });

  test('[common-t1465] a pipe that throws while the copy is made logs a placeholder, never the value', () => {
    const lines = logger.$testCapture();
    let isBroken = false;
    const Explode = definePipe({
      fqn: 'test.hostile.Explode',
      mode: 'log',
      transform(value) {
        if (isBroken) {
          throw new TypeError('the pipe broke');
        }
        return value;
      },
    });
    class Card {
      @Field('leyyo.core.PlainText')
      @Pii({ mask: 'full' })
      holder!: string;
      @Field('leyyo.core.PlainText')
      @Explode()
      note!: string;
    }
    const card = parseInput<Card>({ holder: 'Ada Corvelli', note: 'n' }, Card);
    isBroken = true;
    logger.info('card read', { card });
    const text = JSON.stringify(lines[0]?.fields);
    assert.equal(text.includes('Ada Corvelli'), false);
    assert.equal((lines[0]?.fields as { card: unknown }).card, '[Unreadable]');
  });
});

describe('entity references in the string cast', () => {
  class Named {
    @Field('leyyo.core.PlainText')
    name!: string;
  }

  test('[common-t1466] a reference nested thousands of levels is a 422, not a stack overflow', () => {
    const body = { name: nested(12_000, (inner) => ({ id: inner }), 'x') };
    const error = testTool.errorOf(() => parseInput(body, Named));
    assert.ok(error instanceof ValidationError);
    assert.equal(error.params['$status'], 422);
    const [item] = error.items;
    assert.ok(item instanceof TypeMismatchError);
    assert.equal(item.path, '$.name');
  });

  test('[common-t1467] only a reference whose id is a string, a number or a bigint stands for its id', () => {
    assert.equal(parseInput<Named>({ name: { id: 5 } }, Named).name, '5');
    assert.equal(parseInput<Named>({ name: { id: 'ord-7' } }, Named).name, 'ord-7');
    assert.equal(parseInput<Named>({ name: { id: 9n } }, Named).name, '9');
    for (const id of [{ id: 5 }, true, null, Number.NaN, ['5']]) {
      assert.ok(
        testTool.errorOf(() => parseInput({ name: { id } }, Named)) instanceof ValidationError,
      );
    }
  });
});

describe('the problems of one input', () => {
  test('[common-t1468] a body with hundreds of thousands of wrong values stops at maxIssues', () => {
    class Grid {
      @Field('Array<Array<number>>')
      rows!: number[][];
    }
    const rows = Array.from({ length: 25 }, () => Array.from({ length: 10_000 }, () => 'x'));
    const started = performance.now();
    const error = testTool.errorOf(() => parseInput({ rows }, Grid));
    const elapsedMs = performance.now() - started;
    assert.ok(error instanceof ValidationError);
    assert.equal(error.items.length, 101);
    const last = error.items.at(-1);
    assert.ok(last instanceof TooManyIssuesError);
    assert.equal(last.limit, 100);
    assert.equal(last.path, '$');
    assert.ok(elapsedMs < 1_000, `took ${String(elapsedMs)} ms`);
    assert.ok(error.stack !== undefined && error.stack.length < 100_000);
    assert.doesNotThrow(() => JSON.stringify(error.toJSON()));
  });

  test('[common-t1469] maxIssues counts type problems and broken rules together, also per call', () => {
    class Tags {
      @Field('string[]')
      tags!: string[];
    }
    const error = testTool.errorOf(() =>
      parseInput({ tags: [1, 2, 3, 4, 5] }, Tags, { strict: true, maxIssues: 3 }),
    );
    assert.ok(error instanceof ValidationError);
    assert.deepEqual(
      error.items.map((item) => item.name),
      ['TypeMismatchError', 'TypeMismatchError', 'TypeMismatchError', 'TooManyIssuesError'],
    );
    const fewer = testTool.errorOf(() =>
      parseInput({ tags: [1, 2] }, Tags, { strict: true, maxIssues: 3 }),
    );
    assert.ok(fewer instanceof ValidationError);
    assert.equal(fewer.items.length, 2);
  });

  test('[common-t1470] a union still finds its member after a member with many problems', () => {
    class Either {
      @Field('number[] | string[]')
      values!: number[] | string[];
    }
    const values = Array.from({ length: 500 }, (_, index) => `v${String(index)}`);
    const read = parseInput<Either>({ values }, Either, { maxIssues: 3 });
    assert.equal(read.values.length, 500);
    assert.equal(read.values[499], 'v499');
  });

  test('[common-t1471] a MultipleError joins the stacks of its first five items and counts the rest', () => {
    const items = Array.from({ length: 40 }, (_, index) => new TypeError(`item ${String(index)}`));
    const stack = MultipleError.of(items).stack ?? '';
    assert.equal(stack.match(/Suppressed: /g)?.length, 5);
    assert.ok(stack.includes('    ... 35 more suppressed'));
    assert.equal(stack.includes('item 5'), false);
  });
});
