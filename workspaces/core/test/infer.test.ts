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

/** The paths of the problems of a failed parse. */
function pathsOf(run: () => unknown): readonly string[] {
  const error = testTool.errorOf(run);
  assert.ok(error instanceof ValidationError);
  return error.items.map((i) => String((i as { params: Record<string, unknown> }).params['path']));
}

@Fqn('com.acme.ops.Line')
class Line {
  @Field('string') sku!: string;
  @Field('number') quantity!: number;
}

@Fqn('com.acme.ops.Order')
class Order {
  @Field('string') id!: string;
  @Field('number | undefined') total?: number;
  @Field('com.acme.ops.Line[]') lines!: Line[];
}

@Fqn('com.acme.ops.Audited')
class Audited {
  @Field('string') by!: string;
}

describe('[53.3] utility types in the type expression', () => {
  test('[53.3.1] Partial makes every field of a DTO optional', () => {
    class Patch {
      @Field('Partial<com.acme.ops.Order>') patch!: Partial<Order>;
    }
    const patch = parseInput<Patch>({ patch: { total: 3 } }, Patch).patch;
    testMatch.same([patch.id, patch.total, patch.lines], [undefined, 3, undefined]);
  });

  test('[53.3.2] Pick and Omit keep or drop the named fields', () => {
    class Views {
      @Field("Pick<com.acme.ops.Order, 'id' | 'total'>") pick!: Pick<Order, 'id' | 'total'>;
      @Field("Omit<com.acme.ops.Order, 'lines'>") omit!: Omit<Order, 'lines'>;
    }
    const views = parseInput<Views>(
      { pick: { id: 'a', total: 1, lines: [] }, omit: { id: 'b', lines: [] } },
      Views,
    );
    assert.ok(!('lines' in views.pick) && !('lines' in views.omit));
    testMatch.same([views.pick.id, views.pick.total, views.omit.id], ['a', 1, 'b']);
  });

  test('[53.3.3] Required takes undefined out of the optional fields', () => {
    class Full {
      @Field("Required<Pick<com.acme.ops.Order, 'id' | 'total'>>") full!: Required<Order>;
    }
    assert.ok(pathsOf(() => parseInput({ full: { id: 'a' } }, Full)).includes('$.full.total'));
  });

  test('[53.3.4] NonNullable takes undefined and null out of a type', () => {
    class Strict {
      @Field('NonNullable<string | undefined | null>') name!: string;
    }
    testMatch.same(
      pathsOf(() => parseInput({ name: null }, Strict)),
      ['$.name'],
    );
  });

  test('[53.3.5] an intersection of DTOs keeps the fields of both', () => {
    class Both {
      @Field('com.acme.ops.Audited & Pick<com.acme.ops.Order, "id">') both!: Audited &
        Pick<Order, 'id'>;
    }
    const both = parseInput<Both>({ both: { by: 'u', id: 'x', other: 1 } }, Both).both;
    testMatch.same(Object.keys(both).sort(), ['by', 'id']);
  });

  test('[53.3.6] nested forms report their problems at their path', () => {
    class Patch {
      @Field('Partial<com.acme.ops.Order>') patch!: Partial<Order>;
    }
    testMatch.same(
      pathsOf(() => parseInput({ patch: { lines: [{ sku: 'a', quantity: 'many' }] } }, Patch)),
      ['$.patch.lines[0].quantity'],
    );
  });

  test('[53.3.7] a utility type over something that is no DTO is a developer error', () => {
    class Wrong {
      @Field('Partial<string>') x!: string;
    }
    assert.equal(
      testTool.codeOf(() => parseInput({ x: 'a' }, Wrong)),
      'leyyo.core.type.not-dto',
    );
  });
});

describe('[53.4] rules of a record', () => {
  test('[53.4.1] the rules of a record run in their order, with their options', () => {
    useRecords({
      'com.acme.infer.Mail': {
        fields: {
          email: {
            type: 'string',
            rules: [{ fqn: 'leyyo.core.ToEmail' }, { fqn: 'leyyo.core.Email' }],
          },
          site: {
            type: 'string',
            rules: [{ fqn: 'leyyo.core.Url', options: { protocols: ['https'] } }],
          },
        },
      },
    });
    @Infer()
    @Fqn('com.acme.infer.Mail')
    class Mail {
      email!: string;
      site!: string;
    }
    testMatch.same(
      parseInput<Mail>({ email: ' A@B.CO ', site: 'https://x.y' }, Mail).email,
      'A@b.co',
    );
    testMatch.same(
      pathsOf(() => parseInput({ email: 'a@b.co', site: 'http://x.y' }, Mail)),
      ['$.site'],
    );
  });

  test('[53.4.2] a rule no package defines is a developer error at the first use', () => {
    useRecords({
      'com.acme.infer.Odd': {
        fields: { x: { type: 'string', rules: [{ fqn: 'com.acme.Nope' }] } },
      },
    });
    @Infer()
    @Fqn('com.acme.infer.Odd')
    class Odd {
      x!: string;
    }
    assert.equal(
      testTool.codeOf(() => fieldsOf(Odd)),
      'leyyo.core.types.unknown-rule',
    );
  });
});
