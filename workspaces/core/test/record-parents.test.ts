import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'vitest';
import {
  Field,
  fieldsOf,
  formatType,
  Fqn,
  Infer,
  packageAssets,
  parseInput,
  transform,
  typeRecords,
  ValidationError,
  type AnyClass,
  type TypeRecord,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

const roots: string[] = [];

/** Gives the core the records as the `types.json` of an application. */
function useRecords(types: Readonly<Record<string, TypeRecord>>): void {
  const dir = mkdtempSync(join(tmpdir(), 'leyyo-parents-'));
  roots.push(dir);
  mkdirSync(join(dir, 'leyyo'), { recursive: true });
  writeFileSync(
    join(dir, 'leyyo', 'types.json'),
    JSON.stringify({ version: 1, package: { name: 'app' }, packages: {}, types }),
  );
  packageAssets.useAppDir(dir);
  typeRecords.$testReset();
}

afterEach(() => {
  packageAssets.$testReset();
  typeRecords.$testReset();
  for (const dir of roots.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

/** The fields of a class with their types, as one line each. */
function typesOf(cls: AnyClass): string[] {
  return fieldsOf(cls).map((f) => `${f.name}: ${formatType(f.node)}`);
}

const ORDER: TypeRecord = {
  fields: {
    id: { type: 'string', serverSet: true },
    total: { type: 'leyyo.core.Integer', options: { min: 1, default: 5 } },
    note: { type: 'string | undefined', secret: true },
    at: { type: 'date' },
  },
};

describe('the parents of a type record', () => {
  test('[common-t2188] a utility type in extends gives its fields, with their marks', () => {
    useRecords({
      'velo.parents.Order': ORDER,
      'velo.parents.Create': {
        extends: ["Omit<velo.parents.Order, 'id' | 'at'>"],
        fields: { coupon: { type: 'string' } },
      },
      'velo.parents.Patch': { extends: ["Partial<Pick<velo.parents.Order, 'total' | 'note'>>"] },
      'velo.parents.Full': { extends: ['Required<velo.parents.Order>'] },
      'velo.parents.Sent': { extends: ['ReplaceFields<velo.parents.Order, date, string>'] },
    });
    @Infer()
    @Fqn('velo.parents.Create')
    class Create {}
    @Infer()
    @Fqn('velo.parents.Patch')
    class Patch {}
    @Infer()
    @Fqn('velo.parents.Full')
    class Full {}
    @Infer()
    @Fqn('velo.parents.Sent')
    class Sent {}
    testMatch.same(typesOf(Create), [
      'total: leyyo.core.Integer',
      'note: string | undefined',
      'coupon: string',
    ]);
    testMatch.like(parseInput({ coupon: 'A' }, Create), { total: 5, coupon: 'A' });
    assert.throws(() => parseInput({ total: 0, coupon: 'A' }, Create), ValidationError);
    testMatch.same(typesOf(Patch), [
      'total: leyyo.core.Integer | undefined',
      'note: string | undefined',
    ]);
    // A missing field of a partial type stays missing: no default fills it.
    testMatch.same({ ...parseInput<object>({}, Patch) }, {});
    assert.throws(() => parseInput({ total: 0 }, Patch), ValidationError);
    assert.equal(
      JSON.stringify(transform(parseInput({ note: 'n0te' }, Patch), 'log')).includes('n0te'),
      false,
    );
    assert.ok(typesOf(Full).includes('note: string'));
    assert.ok(typesOf(Sent).includes('at: string'));
    assert.equal(fieldsOf(Sent).find((f) => f.name === 'id')?.serverSet, true);
  });

  test('[common-t2189] an alias record in extends gives the fields of its expression, also generic and as a union member', () => {
    useRecords({
      'velo.parents.Order': ORDER,
      'velo.parents.Stamped': { fields: { stampedBy: { type: 'string', serverSet: true } } },
      'velo.parents.Slim': { alias: "Omit<velo.parents.Order, 'at' | 'note'>" },
      'velo.parents.Stored': { params: ['T'], alias: 'T & velo.parents.Stamped' },
      'velo.parents.Kept': {
        extends: ['velo.parents.Stored<velo.parents.Slim>'],
        fields: { shelf: { type: 'number' } },
      },
      'velo.parents.CardBase': { fields: { kind: { type: "'card'" }, digits: { type: 'string' } } },
      'velo.parents.Card': { alias: 'Required<velo.parents.CardBase>' },
      'velo.parents.Cash': { fields: { kind: { type: "'cash'" } } },
      'velo.parents.Payment': {
        alias: 'velo.parents.Card | velo.parents.Cash',
        discriminant: 'kind',
      },
    });
    @Infer()
    @Fqn('velo.parents.Kept')
    class Kept {}
    testMatch.same(typesOf(Kept), [
      'id: string',
      'total: leyyo.core.Integer',
      'stampedBy: string',
      'shelf: number',
    ]);
    assert.equal(fieldsOf(Kept).find((f) => f.name === 'stampedBy')?.serverSet, true);
    testMatch.like(parseInput({ kind: 'card', digits: '4242' }, 'velo.parents.Payment'), {
      digits: '4242',
    });
  });

  test('[common-t2190] a parent whose fields cannot be told fails with a developer error, not without them', () => {
    useRecords({
      'velo.parents.A': { fields: { state: { type: 'string' } } },
      'velo.parents.B': { fields: { state: { type: 'number' } } },
      'velo.parents.Both': { alias: 'velo.parents.A & velo.parents.B' },
      'velo.parents.Clash': { extends: ['velo.parents.Both'] },
      'velo.parents.Odd': { extends: ['MergePatch<velo.parents.A>'] },
      'velo.parents.Loose': {
        extends: ['Record<string, number>'],
        fields: { a: { type: 'number' } },
      },
    });
    @Infer()
    @Fqn('velo.parents.Clash')
    class Clash {}
    @Infer()
    @Fqn('velo.parents.Odd')
    class Odd {}
    @Infer()
    @Fqn('velo.parents.Loose')
    class Loose {}
    assert.equal(
      testTool.codeOf(() => fieldsOf(Clash)),
      'leyyo.core.dto.field-conflict',
    );
    assert.equal(
      testTool.codeOf(() => fieldsOf(Odd)),
      'leyyo.core.types.parent-without-fields',
    );
    // An index signature has no fields of its own to miss.
    testMatch.same(typesOf(Loose), ['a: number']);
  });
});

describe('an explicit @Field of an @Infer class', () => {
  test('[common-t2191] keeps the marks and the rules its record has: a client never sets a server-set field', () => {
    useRecords({
      'velo.parents.Doc': {
        fields: {
          ownerId: { type: 'string', serverSet: true },
          pin: { type: 'string', secret: true },
          title: {
            type: 'string',
            rules: [{ fqn: 'leyyo.core.PlainText', options: { max: 3 } }],
          },
          plain: { type: 'string', serverSet: true },
        },
      },
    });
    @Infer()
    @Fqn('velo.parents.Doc')
    class Doc {
      @Field('string')
      ownerId!: string;
      @Field('string')
      pin!: string;
      @Field('string')
      title!: string;
      plain!: string;
    }
    const doc = parseInput<Doc>(
      { ownerId: 'attacker', pin: 'p1n-value', title: 'abc', plain: 'attacker' },
      Doc,
    );
    assert.equal(doc.ownerId, undefined);
    assert.equal(doc.plain, undefined);
    assert.equal(JSON.stringify(transform(doc, 'log')).includes('p1n-value'), false);
    assert.throws(() => parseInput({ pin: 'a', title: 'too long' }, Doc), ValidationError);
  });
});
