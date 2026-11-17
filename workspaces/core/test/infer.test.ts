import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  Field,
  Fqn,
  Infer,
  Url,
  ValidationError,
  fieldsOf,
  formatType,
  genericsOf,
  packageAssets,
  parseInput,
  typeRecords,
  type TypeRecord,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

const roots: string[] = [];

/** Makes `types` the records of the application's `assets/leyyo/types.json`. */
function useRecords(types: Readonly<Record<string, TypeRecord>>, version = 1): string {
  const dir = mkdtempSync(join(tmpdir(), 'leyyo-infer-'));
  roots.push(dir);
  mkdirSync(join(dir, 'leyyo'), { recursive: true });
  const file = join(dir, 'leyyo', 'types.json');
  writeFileSync(file, JSON.stringify({ version, package: { name: 'app' }, packages: {}, types }));
  packageAssets.useAppDir(dir);
  typeRecords.$testReset();
  return file;
}

afterEach(() => {
  packageAssets.$testReset();
  typeRecords.$testReset();
  for (const dir of roots.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('[53.1] @Infer', () => {
  test('[53.1.1] takes the fields of the class from its record, in their order', () => {
    useRecords({
      'com.acme.infer.Order': {
        fields: { total: { type: 'number' }, note: { type: 'string | undefined' } },
      },
    });
    @Infer()
    @Fqn('com.acme.infer.Order')
    class Order {
      total!: number;
      note?: string;
    }
    testMatch.same(
      fieldsOf(Order).map((f) => [f.name, formatType(f.node)]),
      [
        ['total', 'number'],
        ['note', 'string | undefined'],
      ],
    );
    testMatch.same(parseInput<Order>({ total: 5 }, Order).total, 5);
  });

  test('[53.1.2] a @Field on a field wins over its record', () => {
    useRecords({
      'com.acme.infer.Wins': { fields: { size: { type: 'string' }, rest: { type: 'boolean' } } },
    });
    @Infer()
    @Fqn('com.acme.infer.Wins')
    class Wins {
      @Field('number') size!: number;
      rest!: boolean;
    }
    testMatch.same(
      fieldsOf(Wins).map((f) => formatType(f.node)),
      ['number', 'boolean'],
    );
  });

  test('[53.1.3] a validator FQN as the type implies the validator and its canonical pipe', () => {
    useRecords({ 'com.acme.infer.Contact': { fields: { email: { type: 'leyyo.core.Email' } } } });
    @Infer()
    @Fqn('com.acme.infer.Contact')
    class Contact {
      email!: string;
    }
    testMatch.same(
      parseInput<Contact>({ email: ' Ali@Example.COM ' }, Contact).email,
      'Ali@example.com',
    );
    assert.throws(() => parseInput({ email: 'nope' }, Contact), ValidationError);
  });

  test('[53.1.4] a validator of the same FQN on the field replaces the implied one', () => {
    useRecords({ 'com.acme.infer.Site': { fields: { url: { type: 'leyyo.core.Url' } } } });
    @Infer()
    @Fqn('com.acme.infer.Site')
    class Site {
      @Url({ protocols: ['https'] }) url!: string;
    }
    assert.throws(() => parseInput({ url: 'http://a.b' }, Site), ValidationError);
    testMatch.same(parseInput<Site>({ url: 'https://a.b' }, Site).url, 'https://a.b');
    testMatch.same(
      fieldsOf(Site)[0]?.validators.map((v) => v.spec.fqn),
      ['leyyo.core.Url'],
    );
  });

  test('[53.1.5] a missing record fails at the first use, never as the class is defined', () => {
    useRecords({});
    @Infer()
    @Fqn('com.acme.infer.Missing')
    class Missing {
      x!: string;
    }
    assert.equal(
      testTool.codeOf(() => fieldsOf(Missing)),
      'leyyo.core.types.no-record',
    );
  });

  test('[53.1.6] an @Infer class without an FQN is a developer error at its first use', () => {
    useRecords({});
    @Infer()
    class Nameless {
      x!: string;
    }
    assert.equal(
      testTool.codeOf(() => fieldsOf(Nameless)),
      'leyyo.core.types.no-fqn',
    );
  });

  test('[53.1.7] the files are read once, until a reset', () => {
    const file = useRecords({ 'com.acme.infer.Once': { fields: { a: { type: 'string' } } } });
    assert.ok(typeRecords.find('com.acme.infer.Once') !== undefined);
    writeFileSync(file, JSON.stringify({ version: 1, types: {} }));
    assert.ok(typeRecords.find('com.acme.infer.Once') !== undefined);
    typeRecords.$testReset();
    assert.equal(typeRecords.find('com.acme.infer.Once'), undefined);
  });

  test('[53.1.8] a file of another layout is a developer error', () => {
    useRecords({}, 2);
    assert.equal(
      testTool.codeOf(() => typeRecords.find('x.Y')),
      'leyyo.core.types.version',
    );
  });

  test('[53.1.9] the type parameters and the parents come from the record', () => {
    useRecords({
      'com.acme.infer.Base': { fields: { id: { type: 'string' } } },
      'com.acme.infer.Page': {
        params: ['T'],
        extends: ['com.acme.infer.Base'],
        fields: { items: { type: 'T[]' } },
      },
    });
    @Infer()
    @Fqn('com.acme.infer.Page')
    class Page<T> {
      id!: string;
      items!: T[];
    }
    testMatch.same(genericsOf(Page).params, ['T']);
    testMatch.same(
      fieldsOf(Page).map((f) => f.name),
      ['id', 'items'],
    );
  });
});

describe('[53.2] format types', () => {
  test('[53.2.1] a validator FQN in @Field casts to its primitive and checks the value', () => {
    class Server {
      @Field('leyyo.core.Port') port!: number;
    }
    testMatch.same(parseInput<Server>({ port: '8080' }, Server).port, 8080);
    assert.throws(() => parseInput({ port: 70000 }, Server), ValidationError);
  });
});
