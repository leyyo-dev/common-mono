import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type UniversalDecorator,
  compileHandler,
  defineEndpoint,
  defineHost,
  Output,
  Pii,
  redact,
  Secret,
  transform,
  AllowExtraProperties,
  cast,
  config,
  Container,
  DeveloperError,
  Lifecycle,
  Registry,
  classOfNode,
  Dto,
  Exclude,
  ServerSet,
  Strict,
  logger,
  Field,
  Fqn,
  Infer,
  TypeSyntaxError,
  classRulesOf,
  defineShape,
  defineValidator,
  fieldsOfNode,
  refType,
  shapeClassOf,
  Url,
  ValidationError,
  fieldsOf,
  formatType,
  genericsOf,
  packageAssets,
  parseInput,
  PartialType,
  RequiredType,
  typeRecords,
  developerWarnings,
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
  config.$testReset();
  developerWarnings.$testReset();
  logger.$testReset();
  packageAssets.$testReset();
  typeRecords.$testReset();
  for (const dir of roots.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('@Infer', () => {
  test('[common-t737] takes the fields of the class from its record, in their order', () => {
    useRecords({
      'velo.infer.Order': {
        fields: { total: { type: 'number' }, note: { type: 'string | undefined' } },
      },
    });
    @Infer()
    @Fqn('velo.infer.Order')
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

  test('[common-t738] a @Field on a field wins over its record', () => {
    useRecords({
      'velo.infer.Wins': { fields: { size: { type: 'string' }, rest: { type: 'boolean' } } },
    });
    @Infer()
    @Fqn('velo.infer.Wins')
    class Wins {
      @Field('number')
      size!: number;
      rest!: boolean;
    }
    testMatch.same(
      fieldsOf(Wins).map((f) => formatType(f.node)),
      ['number', 'boolean'],
    );
  });

  test('[common-t739] a validator FQN as the type implies the validator and its canonical pipe', () => {
    useRecords({ 'velo.infer.Contact': { fields: { email: { type: 'leyyo.core.Email' } } } });
    @Infer()
    @Fqn('velo.infer.Contact')
    class Contact {
      email!: string;
    }
    testMatch.same(
      parseInput<Contact>({ email: ' Ali@Example.COM ' }, Contact).email,
      'Ali@example.com',
    );
    assert.throws(() => parseInput({ email: 'nope' }, Contact), ValidationError);
  });

  test('[common-t740] a validator of the same FQN on the field replaces the implied one', () => {
    useRecords({ 'velo.infer.Site': { fields: { url: { type: 'leyyo.core.Url' } } } });
    @Infer()
    @Fqn('velo.infer.Site')
    class Site {
      @Url({ protocols: ['https'] })
      url!: string;
    }
    assert.throws(() => parseInput({ url: 'http://a.b' }, Site), ValidationError);
    testMatch.same(parseInput<Site>({ url: 'https://a.b' }, Site).url, 'https://a.b');
    testMatch.same(
      fieldsOf(Site)[0]?.validators.map((v) => v.spec.fqn),
      ['leyyo.core.Url'],
    );
  });

  test('[common-t741] a missing record fails at the first use, never as the class is defined', () => {
    useRecords({});
    @Infer()
    @Fqn('velo.infer.Missing')
    class Missing {
      x!: string;
    }
    assert.equal(
      testTool.codeOf(() => fieldsOf(Missing)),
      'leyyo.core.types.no-record',
    );
  });

  test('[common-t742] an @Infer class without an FQN is a developer error at its first use', () => {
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

  test('[common-t743] the files are read once, until a reset', () => {
    const file = useRecords({ 'velo.infer.Once': { fields: { a: { type: 'string' } } } });
    assert.ok(typeRecords.find('velo.infer.Once') !== undefined);
    writeFileSync(file, JSON.stringify({ version: 1, types: {} }));
    assert.ok(typeRecords.find('velo.infer.Once') !== undefined);
    typeRecords.$testReset();
    assert.equal(typeRecords.find('velo.infer.Once'), undefined);
  });

  test('[common-t744] a file of another layout is a developer error', () => {
    useRecords({}, 2);
    assert.equal(
      testTool.codeOf(() => typeRecords.find('x.Y')),
      'leyyo.core.types.version',
    );
  });

  test('[common-t745] the type parameters and the parents come from the record', () => {
    useRecords({
      'velo.infer.Base': { fields: { id: { type: 'string' } } },
      'velo.infer.Page': {
        params: ['T'],
        extends: ['velo.infer.Base'],
        fields: { items: { type: 'T[]' } },
      },
    });
    @Infer()
    @Fqn('velo.infer.Page')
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
  test('[common-t1939] a parent with type arguments gives its fields with the parameters bound (cli-671)', () => {
    useRecords({
      'velo.infer.Box': {
        params: ['T'],
        fields: { value: { type: 'T' }, values: { type: 'T[] | undefined' } },
      },
      'velo.infer.CountBox': {
        extends: ['velo.infer.Box<number>'],
        fields: { label: { type: 'string' } },
      },
    });
    @Infer()
    @Fqn('velo.infer.CountBox')
    class CountBox {
      value!: number;
      values?: number[];
      label!: string;
    }
    testMatch.same(
      fieldsOf(CountBox).map((f) => f.name),
      ['value', 'values', 'label'],
    );
    testMatch.like(parseInput<CountBox>({ value: 3, values: [1], label: 'a' }, CountBox), {
      value: 3,
      values: [1],
    });
    assert.throws(() => parseInput({ value: 'x', label: 'a' }, CountBox), ValidationError);
    assert.throws(
      () => parseInput({ value: 1, values: ['x'], label: 'a' }, CountBox),
      ValidationError,
    );
  });
});

describe('format types', () => {
  test('[common-t746] a validator FQN in @Field casts to its primitive and checks the value', () => {
    class Server {
      @Field('leyyo.core.Port')
      port!: number;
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

@Fqn('velo.ops.Line')
class Line {
  @Field('string')
  sku!: string;
  @Field('number')
  quantity!: number;
}

@Fqn('velo.ops.Order')
class Order {
  @Field('string')
  id!: string;
  @Field('number | undefined')
  total?: number;
  @Field('velo.ops.Line[]')
  lines!: Line[];
}

@Fqn('velo.ops.Audited')
class Audited {
  @Field('string')
  by!: string;
}

describe('utility types in the type expression', () => {
  test('[common-t747] Partial makes every field of a DTO optional', () => {
    class Patch {
      @Field('Partial<velo.ops.Order>')
      patch!: Partial<Order>;
    }
    const patch = parseInput<Patch>({ patch: { total: 3 } }, Patch).patch;
    testMatch.same([patch.id, patch.total, patch.lines], [undefined, 3, undefined]);
  });

  test('[common-t748] Pick and Omit keep or drop the named fields', () => {
    class Views {
      @Field("Pick<velo.ops.Order, 'id' | 'total'>")
      pick!: Pick<Order, 'id' | 'total'>;
      @Field("Omit<velo.ops.Order, 'lines'>")
      omit!: Omit<Order, 'lines'>;
    }
    const views = parseInput<Views>(
      { pick: { id: 'a', total: 1, lines: [] }, omit: { id: 'b', lines: [] } },
      Views,
    );
    assert.ok(!('lines' in views.pick) && !('lines' in views.omit));
    testMatch.same([views.pick.id, views.pick.total, views.omit.id], ['a', 1, 'b']);
  });

  test('[common-t749] Required takes undefined out of the optional fields', () => {
    class Full {
      @Field("Required<Pick<velo.ops.Order, 'id' | 'total'>>")
      full!: Required<Order>;
    }
    assert.ok(pathsOf(() => parseInput({ full: { id: 'a' } }, Full)).includes('$.full.total'));
  });

  test('[common-t750] NonNullable takes undefined and null out of a type', () => {
    class Strict {
      @Field('NonNullable<string | undefined | null>')
      name!: string;
    }
    testMatch.same(
      pathsOf(() => parseInput({ name: null }, Strict)),
      ['$.name'],
    );
  });

  test('[common-t751] an intersection of DTOs keeps the fields of both', () => {
    class Both {
      @Field('velo.ops.Audited & Pick<velo.ops.Order, "id">')
      both!: Audited & Pick<Order, 'id'>;
    }
    const both = parseInput<Both>({ both: { by: 'u', id: 'x', other: 1 } }, Both).both;
    testMatch.same(Object.keys(both).sort(), ['by', 'id']);
  });

  test('[common-t752] nested forms report their problems at their path', () => {
    class Patch {
      @Field('Partial<velo.ops.Order>')
      patch!: Partial<Order>;
    }
    testMatch.same(
      pathsOf(() => parseInput({ patch: { lines: [{ sku: 'a', quantity: 'many' }] } }, Patch)),
      ['$.patch.lines[0].quantity'],
    );
  });

  test('[common-t753] a utility type over something that is no DTO is a developer error', () => {
    class Wrong {
      @Field('Partial<string>')
      x!: string;
    }
    assert.equal(
      testTool.codeOf(() => parseInput({ x: 'a' }, Wrong)),
      'leyyo.core.type.not-dto',
    );
  });
});

describe('ReplaceFields, the form of a mapped type alias', () => {
  @Fqn('velo.ops.Pause')
  class Pause {
    @Field('string')
    reason!: string;
    @Field('date')
    at!: Date;
    @Field('date | undefined')
    until?: Date;
    @Field('string | date')
    note!: string | Date;
  }

  test('[common-t1573] a field inside From gets To and keeps being optional; the others stay', () => {
    assert.equal(fieldsOf(Pause).length, 4);
    class Stored {
      @Field('ReplaceFields<velo.ops.Pause, date | undefined, string>')
      pause!: { reason: string; at: string; until?: string; note: string | Date };
    }
    const pause = parseInput<Stored>(
      { pause: { reason: 'r', at: '2026-11-29T10:00:00Z', note: 'n' } },
      Stored,
    ).pause;
    // Texts stay texts: `at` is no longer a date.
    testMatch.same([pause.reason, pause.at, pause.until], ['r', '2026-11-29T10:00:00Z', undefined]);
    const paths = pathsOf(() =>
      parseInput({ pause: { reason: 'r', at: { a: 1 }, until: { b: 2 }, note: 'n' } }, Stored),
    );
    testMatch.same(paths, ['$.pause.at', '$.pause.until']);
  });

  test('[common-t1574] a field partly outside From keeps its type, as T[K] extends From does', () => {
    class Stored {
      @Field('ReplaceFields<velo.ops.Pause, date, string>')
      pause!: { reason: string; at: string; until?: Date; note: string | Date };
    }
    // `until` is `date | undefined`, not inside `date`; `note` is `string | date`.
    const pause = parseInput<Stored>(
      { pause: { reason: 'r', at: 'x', until: '2026-11-29T10:00:00Z', note: '2026-11-29' } },
      Stored,
    ).pause;
    assert.equal(pause.at, 'x');
    assert.ok(pause.until instanceof Date);
  });

  test('[common-t2154] a replaced field that is @Secret or @Pii stays hidden', () => {
    @Fqn('velo.ops.Person')
    class Person {
      @Field('date')
      @Pii()
      birthDate!: Date;
      @Field('date')
      @Secret()
      resetAt!: Date;
    }
    assert.equal(fieldsOf(Person).length, 2);
    class Stored {
      @Field('ReplaceFields<velo.ops.Person, date, string>')
      person!: { birthDate: string; resetAt: string };
    }
    const stored = parseInput<Stored>(
      { person: { birthDate: '1990-05-17', resetAt: '2026-12-24' } },
      Stored,
    );
    const logged = JSON.stringify(transform(stored, 'log'));
    assert.ok(!logged.includes('1990') && !logged.includes('2026'), logged);
    const sent = JSON.stringify(transform(stored, 'response'));
    assert.ok(!sent.includes('resetAt'), sent);
  });

  test('[common-t1575] it nests in the other utility types and needs a DTO', () => {
    class Patch {
      @Field('Partial<ReplaceFields<velo.ops.Pause, date | undefined, string>>')
      pause!: Partial<{ reason: string; at: string }>;
    }
    testMatch.same(parseInput<Patch>({ pause: { at: 'later' } }, Patch).pause.at, 'later');
    class Wrong {
      @Field('ReplaceFields<string, date, string>')
      x!: string;
    }
    assert.equal(
      testTool.codeOf(() => parseInput({ x: 'a' }, Wrong)),
      'leyyo.core.type.not-dto',
    );
  });
});

describe('the records of the core', () => {
  test('[common-t1576] PublicError has a record, so a field of it is checked as one', () => {
    // The core's own folder, as its guard registers it (afterEach forgets every package).
    packageAssets.add('@leyyo/core', new URL('../src/leyyo/guard.ts', import.meta.url).href);
    typeRecords.$testReset();
    class Notice {
      @Field('leyyo.core.PublicError')
      error!: { name: string };
    }
    const notice = parseInput<Notice>(
      { error: { name: 'x.Failed', message: 'm', params: { a: 1 }, items: [] } },
      Notice,
    );
    assert.equal(notice.error.name, 'x.Failed');
    testMatch.same(
      pathsOf(() => parseInput({ error: { name: 'x', message: 'm', params: 3 } }, Notice)),
      ['$.error.params'],
    );
  });
});

describe('rules of a record', () => {
  test('[common-t754] the rules of a record run in their order, with their options', () => {
    useRecords({
      'velo.infer.Mail': {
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
    @Fqn('velo.infer.Mail')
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

  test('[common-t755] a rule no package defines is a developer error at the first use', () => {
    useRecords({
      'velo.infer.Odd': {
        fields: { x: { type: 'string', rules: [{ fqn: 'velo.Nope' }] } },
      },
    });
    @Infer()
    @Fqn('velo.infer.Odd')
    class Odd {
      x!: string;
    }
    assert.equal(
      testTool.codeOf(() => fieldsOf(Odd)),
      'leyyo.core.types.unknown-rule',
    );
  });
});

describe('shapes', () => {
  test('[common-t756] an interface named by its FQN casts to a plain object of its fields', () => {
    useRecords({
      'velo.shape.CreateOrder': {
        fields: { id: { type: 'string' }, total: { type: 'number' } },
      },
    });
    class Request {
      @Field('velo.shape.CreateOrder')
      body!: { id: string; total: number };
    }
    const body = parseInput<Request>({ body: { id: 'a', total: 2, extra: true } }, Request).body;
    assert.equal(Object.getPrototypeOf(body), Object.prototype);
    testMatch.same(body, { id: 'a', total: 2 });
    testMatch.same(
      pathsOf(() => parseInput({ body: { id: 'a', total: 'x' } }, Request)),
      ['$.body.total'],
    );
  });

  test('[common-t1343] an optional field the input left out gets no key, so the shape keeps its JSON', () => {
    useRecords({
      'velo.shape.Rental': {
        fields: { id: { type: 'string' }, phone: { type: 'string | undefined' } },
      },
    });
    const rental = parseInput<object>({ id: 'r-1' }, 'velo.shape.Rental');
    assert.deepEqual(rental, { id: 'r-1' });
    assert.equal('phone' in rental, false);
    // A key given as undefined (or as null, which the type takes as undefined) is absent too, so
    // `{ ...stored, ...input }` never wipes a stored value (nvl-t201).
    assert.equal(
      'phone' in parseInput<object>({ id: 'r-1', phone: undefined }, 'velo.shape.Rental'),
      false,
    );
  });

  test('[common-t757] defineShape adds what the type cannot say', () => {
    useRecords({
      'velo.shape.Account': {
        fields: { name: { type: 'string' }, password: { type: 'string' } },
      },
    });
    defineShape<{ name: string; password: string }>('velo.shape.Account', {
      password: [Exclude()],
    });
    const shape = shapeClassOf('velo.shape.Account');
    assert.ok(shape !== undefined);
    testMatch.same(
      fieldsOf(shape).map((f) => [f.name, f.exclude]),
      [
        ['name', false],
        ['password', true],
      ],
    );
  });

  test('[common-t2143] an answer of a shape never carries its secret and excluded fields, also with a key the shape does not declare', async () => {
    useRecords({
      'velo.shape.Vault': {
        fields: {
          name: { type: 'string' },
          password: { type: 'string' },
          internal: { type: 'string' },
        },
      },
      'velo.shape.Vaults': {
        fields: {
          main: { type: 'velo.shape.Vault' },
          all: { type: 'velo.shape.Vault[]' },
          byName: { type: 'Record<string, velo.shape.Vault>' },
          either: { type: 'velo.shape.Vault | string' },
        },
      },
    });
    defineShape<{ name: string; password: string; internal: string }>('velo.shape.Vault', {
      password: [Secret()],
      internal: [Exclude()],
    });
    const hostDef = defineHost({ fqn: 'velo.shape.VaultHost', context: 'http' });
    const Host = hostDef.factory(() => hostDef.decorate());
    const runDef = defineEndpoint<string>({ fqn: 'velo.shape.VaultRun', context: 'http' });
    const Run = runDef.factory((path: string) => runDef.decorate(path));
    const row = { name: 'Ada', password: 'hunter2', internal: 'x' };
    // A new column of the table: the compiled plan leaves such an answer to the pipeline.
    const wide = { ...row, updatedAt: 1 };
    @Host()
    class VaultController {
      @Run('/exact')
      @Output('velo.shape.Vault')
      exact(): object {
        return row;
      }

      @Run('/wide')
      @Output('velo.shape.Vault')
      wide(): object {
        return wide;
      }

      @Run('/nested')
      @Output('velo.shape.Vaults')
      nested(): object {
        return { main: wide, all: [row, wide], byName: { a: wide }, either: wide };
      }
    }
    const bodyOf = async (member: string): Promise<unknown> => {
      const plan = compileHandler(VaultController, member, {
        container: new Container({ classes: [VaultController] }),
      });
      const result = await plan.invoke({});
      assert.ok(result.ok, member);
      return result.body;
    };
    const sent = { name: 'Ada' };
    testMatch.same(await bodyOf('exact'), sent);
    testMatch.same(await bodyOf('wide'), sent);
    testMatch.same(await bodyOf('nested'), {
      main: sent,
      all: [sent, sent],
      byName: { a: sent },
      either: sent,
    });
  });

  test('[common-t2144] the log copy of a value cast to a shape masks its personal and secret fields', () => {
    useRecords({
      'velo.shape.Person': {
        fields: {
          city: { type: 'string' },
          nationalId: { type: 'string' },
          password: { type: 'string' },
        },
      },
    });
    defineShape<{ city: string; nationalId: string; password: string }>('velo.shape.Person', {
      nationalId: [Pii({ mask: 'full' })],
      password: [Secret()],
    });
    const person = parseInput<object>(
      { city: 'Izmir', nationalId: '12345678901', password: 'hunter2' },
      'velo.shape.Person',
    );
    const logged = JSON.stringify(redact({ person }));
    assert.ok(logged.includes('Izmir'));
    assert.equal(logged.includes('12345678901'), false);
    assert.equal(logged.includes('hunter2'), false);
    // The value itself stays as it was cast.
    assert.equal((person as { password: string }).password, 'hunter2');
  });

  test('[common-t758] defineShape without an FQN, after a use, or twice is a developer error', () => {
    useRecords({ 'velo.shape.Used': { fields: { a: { type: 'string' } } } });
    assert.equal(
      testTool.codeOf(() => {
        defineShape<{ a: string }>({ a: [] });
      }),
      'leyyo.core.shape.no-fqn',
    );
    shapeClassOf('velo.shape.Used');
    assert.equal(
      testTool.codeOf(() => {
        defineShape<{ a: string }>('velo.shape.Used', { a: [] });
      }),
      'leyyo.core.shape.late',
    );
    defineShape<{ a: string }>('velo.shape.Twice', { a: [] });
    assert.equal(
      testTool.codeOf(() => {
        defineShape<{ a: string }>('velo.shape.Twice', { a: [] });
      }),
      'leyyo.core.shape.repeated',
    );
  });

  test('[common-t759] fieldsOfNode reads the fields of a class or a shape', () => {
    useRecords({ 'velo.shape.Reader': { fields: { a: { type: 'string' } } } });
    testMatch.same(
      fieldsOfNode(refType('velo.shape.Reader'))?.map((f) => f.name),
      ['a'],
    );
    testMatch.same(
      fieldsOfNode(refType('velo.ops.Line'))?.map((f) => f.name),
      ['sku', 'quantity'],
    );
    assert.equal(fieldsOfNode(refType('string')), undefined);
  });
});

/** A validator that checks a whole object: at least one of the keys has a value. */
const HasAny = defineValidator<readonly string[], 'field' | 'class'>({
  fqn: 'velo.test.HasAny',
  targets: ['field', 'class'],
  message: 'Needs one of {{keys}}',
  check: (value, keys) =>
    keys.some((k) => (value as Record<string, unknown> | undefined)?.[k] !== undefined)
      ? undefined
      : { keys: keys.join(', ') },
});

describe('class-level rules', () => {
  test('[common-t760] a validator with the class target checks the whole input of the DTO', () => {
    @HasAny(['email', 'phone'])
    class Contact {
      @Field('string | undefined')
      email?: string;
      @Field('string | undefined')
      phone?: string;
    }
    testMatch.same(parseInput<Contact>({ phone: '1' }, Contact).phone, '1');
    testMatch.same(
      pathsOf(() => parseInput({}, Contact)),
      ['$'],
    );
    testMatch.same(
      classRulesOf(Contact).map((r) => r.spec.fqn),
      ['velo.test.HasAny'],
    );
  });

  test('[common-t1350] a rule of a class takes the message of the variant its check names, as on a field', () => {
    const MinWidth = defineValidator<number, 'field' | 'class'>({
      fqn: 'velo.test.MinWidth',
      targets: ['field', 'class'],
      message: 'Must be an image size',
      variants: { 'min-width': 'Width must be at least {{limit}} pixels' },
      check: (value, limit) => {
        const width = (value as { width?: number } | undefined)?.width ?? 0;
        return width >= limit ? undefined : { $variant: 'min-width', limit, actual: width };
      },
    });
    @MinWidth(640)
    class Image {
      @Field('number')
      width!: number;
    }
    const error = testTool.errorOf(() => parseInput({ width: 64 }, Image)) as ValidationError;
    assert.ok(error instanceof ValidationError);
    const [violation] = error.items as { message: string }[];
    assert.equal(violation?.message, 'Width must be at least 640 pixels');
  });

  test('[common-t761] the rules of a record check the whole value of a shape', () => {
    useRecords({
      'velo.shape.Reach': {
        fields: { email: { type: 'string | undefined' }, phone: { type: 'string | undefined' } },
        rules: [{ fqn: 'velo.test.HasAny', options: ['email', 'phone'] }],
      },
    });
    class Request {
      @Field('velo.shape.Reach')
      reach!: object;
    }
    testMatch.same(
      pathsOf(() => parseInput({ reach: {} }, Request)),
      ['$.reach'],
    );
  });

  test("[common-t1445] a project's own class rule of a record or of defineShape checks a shape", () => {
    // `interface InvoiceDto extends foobar.SameCurrency` and `foobar.TaxRule<{ max: 20 }>` of
    // `RuleTag`, read by leyyo extract into the record.
    defineValidator({
      fqn: 'foobar.SameCurrency',
      targets: ['class'],
      message: 'Must be in one currency',
      check: (value) => {
        const { net, vat } = value as { net?: { cur?: string }; vat?: { cur?: string } };
        return net?.cur === vat?.cur ? undefined : {};
      },
    });
    defineValidator<{ readonly max: number }>({
      fqn: 'foobar.TaxRule',
      message: 'Must be at most {{max}}',
      check: (value, options) =>
        (value as number) <= options.max ? undefined : { max: options.max },
    });
    const NoNote = defineValidator({
      fqn: 'foobar.NoNote',
      targets: ['class'],
      message: 'Must have no note',
      check: (value) => ((value as { note?: string }).note === undefined ? undefined : {}),
    });
    const money = { type: 'velo.shape.Money' };
    useRecords({
      'velo.shape.Money': { fields: { cur: { type: 'string' } } },
      'velo.shape.Invoice': {
        fields: {
          net: money,
          vat: money,
          rate: { type: 'number', rules: [{ fqn: 'foobar.TaxRule', options: { max: 20 } }] },
          note: { type: 'string | undefined' },
        },
        rules: [{ fqn: 'foobar.SameCurrency' }],
      },
    });
    defineShape<{ note?: string }>('velo.shape.Invoice', {}, [NoNote()]);
    class Request {
      @Field('velo.shape.Invoice')
      invoice!: object;
    }
    const good = { net: { cur: 'TRY' }, vat: { cur: 'TRY' }, rate: 20 };
    testMatch.same(parseInput<Request>({ invoice: good }, Request).invoice, good);
    testMatch.same(
      pathsOf(() => parseInput({ invoice: { ...good, vat: { cur: 'EUR' } } }, Request)),
      ['$.invoice'],
    );
    testMatch.same(
      pathsOf(() => parseInput({ invoice: { ...good, rate: 21 } }, Request)),
      ['$.invoice.rate'],
    );
    testMatch.same(
      pathsOf(() => parseInput({ invoice: { ...good, note: 'x' } }, Request)),
      ['$.invoice'],
    );
  });

  test('[common-t1446] a record rule of a type whose validator checks fields only is a developer error', () => {
    defineValidator({ fqn: 'foobar.FieldOnly', message: 'x', check: () => undefined });
    useRecords({
      'velo.shape.Odd': { fields: { a: { type: 'string' } }, rules: [{ fqn: 'foobar.FieldOnly' }] },
    });
    const cls = shapeClassOf('velo.shape.Odd');
    assert.ok(cls !== undefined);
    assert.equal(
      testTool.codeOf(() => classRulesOf(cls)),
      'leyyo.core.types.not-class-rule',
    );
  });

  test('[common-t762] a validator without the class target cannot be put on a class', () => {
    assert.equal(
      testTool.codeOf(() => {
        // tsc refuses it too; widened to reach the registry's check.
        @(Url() as UniversalDecorator)
        class Wrong {}
        return Wrong;
      }),
      'leyyo.core.decorator.invalid-target',
    );
  });
});

describe('undeclared fields, limits and marks', () => {
  test('[common-t763] by default undeclared fields are dropped and logged by key, once a minute', () => {
    const lines = logger.$testCapture();
    class Plain {
      @Field('string')
      name!: string;
    }
    const value = parseInput<Plain>({ name: 'a', role: 'admin' }, Plain);
    assert.ok(!('role' in value));
    parseInput({ name: 'b', other: 1 }, Plain);
    const dropped = lines.filter((l) => l.message === 'undeclared input fields were dropped');
    testMatch.same(
      dropped.map((l) => l.fields?.['keys']),
      [['role']],
    );
    assert.ok(!JSON.stringify(dropped).includes('admin'));
  });

  test('[common-t764] @AllowExtraProperties keeps them, @Strict and extra reject refuse them', () => {
    @AllowExtraProperties()
    class Open {
      @Field('string')
      name!: string;
    }
    @Strict()
    class Closed {
      @Field('string')
      name!: string;
    }
    @Dto({ extra: 'reject' })
    class Rejecting {
      @Field('string')
      name!: string;
    }
    testMatch.same(
      (parseInput<Open>({ name: 'a', meta: { x: 1 } }, Open) as Open & { meta: unknown }).meta,
      { x: 1 },
    );
    testMatch.same(
      pathsOf(() => parseInput({ name: 'a', meta: 1 }, Closed)),
      ['$.meta'],
    );
    testMatch.same(
      pathsOf(() => parseInput({ name: 'a', meta: 1 }, Rejecting)),
      ['$.meta'],
    );
  });

  test('[common-t765] the application default and the marker of a record decide the rest', () => {
    useRecords({
      'velo.limits.Loose': { extra: 'allow', fields: { a: { type: 'string' } } },
    });
    class Plain {
      @Field('string')
      name!: string;
    }
    testMatch.same(
      pathsOf(() => parseInput({ name: 'a', x: 1 }, Plain, { extra: 'reject' })),
      ['$.x'],
    );
    class Holder {
      @Field('velo.limits.Loose')
      loose!: Record<string, unknown>;
    }
    testMatch.same(parseInput<Holder>({ loose: { a: 'b', c: 1 } }, Holder).loose, {
      a: 'b',
      c: 1,
    });
  });

  test('[common-t766] too many items or keys are reported, never walked', () => {
    class Bulk {
      @Field('number[]')
      items!: number[];
      @Field('Record<string, number>')
      map!: Record<string, number>;
    }
    testMatch.same(
      pathsOf(() => parseInput({ items: [1, 2, 3], map: {} }, Bulk, { maxItems: 2 })),
      ['$.items'],
    );
    testMatch.same(
      pathsOf(() => parseInput({ items: [], map: {}, a: 1 }, Bulk, { maxKeys: 2 })),
      ['$'],
    );
  });

  test('[common-t767] a server-set field ignores its input value', () => {
    class Item {
      @ServerSet()
      @Field('string | undefined')
      id?: string;
      @Field('string')
      name!: string;
    }
    const item = parseInput<Item>({ id: 'forged', name: 'a' }, Item);
    testMatch.same([item.id, item.name], [undefined, 'a']);
    useRecords({
      'velo.limits.Row': {
        fields: { id: { type: 'string | undefined', serverSet: true }, name: { type: 'string' } },
      },
    });
    class Holder {
      @Field('velo.limits.Row')
      row!: { id?: string; name: string };
    }
    testMatch.same(parseInput<Holder>({ row: { id: 'x', name: 'n' } }, Holder).row, {
      id: undefined,
      name: 'n',
    });
  });

  test('[common-t768] a format default fills a missing value; a secret is masked in logs', () => {
    useRecords({
      'velo.limits.Page': {
        fields: {
          limit: { type: 'number', options: { default: 10 } },
          token: { type: 'string | undefined', secret: true },
        },
      },
    });
    class Holder {
      @Field('velo.limits.Page')
      page!: { limit: number; token?: string };
    }
    testMatch.same(parseInput<Holder>({ page: {} }, Holder).page.limit, 10);
    const shape = shapeClassOf('velo.limits.Page');
    assert.ok(shape !== undefined);
    testMatch.same(
      fieldsOf(shape)
        .find((f) => f.name === 'token')
        ?.pipes.get('log')
        ?.map((p) => p.spec.fqn),
      ['leyyo.core.Secret'],
    );
  });

  test('[common-t1602] a partial type never fills a missing field with a format default', () => {
    useRecords({
      'velo.patch.Page': {
        fields: {
          limit: { type: 'leyyo.core.Integer', options: { min: 1, default: 10 } },
          name: { type: 'string' },
        },
      },
    });
    const shape = shapeClassOf('velo.patch.Page');
    assert.ok(shape !== undefined);
    // The abuse: a PATCH that leaves limit out must not write 10 over the stored value.
    const patch = parseInput<Record<string, unknown>>({ name: 'x' }, PartialType(shape as never));
    assert.equal(Object.hasOwn(patch, 'limit'), false);
    const viaExpression = parseInput<Record<string, unknown>>({}, 'Partial<velo.patch.Page>');
    assert.equal(Object.hasOwn(viaExpression, 'limit'), false);
    // A sent value still goes through the format's rules, and the base keeps its default.
    testMatch.same(
      [...pathsOf(() => parseInput({ limit: 0 }, PartialType(shape as never)))],
      ['$.limit'],
    );
    testMatch.same(parseInput<{ limit: number }>({ name: 'x' }, shape).limit, 10);
    // Required again, the field must be sent: the default is not brought back.
    assert.throws(
      () => parseInput({ name: 'x' }, RequiredType(PartialType(shape as never))),
      ValidationError,
    );
  });

  test('[common-t769] a cast of an answer logs its dropped fields as output, apart from the input', () => {
    const lines = logger.$testCapture();
    class Shared {
      @Field('string')
      name!: string;
    }
    parseInput({ name: 'a', role: 'admin' }, Shared);
    const answer = cast<Shared>({ name: 'b', secret: 'x' }, Shared, { side: 'output' });
    assert.ok(!('secret' in answer));
    const dropped = lines.filter((l) => l.message.startsWith('undeclared '));
    testMatch.same(
      dropped.map((l) => [l.message, l.fields?.['keys']]),
      [
        ['undeclared input fields were dropped', ['role']],
        ['undeclared output fields were dropped', ['secret']],
      ],
    );
  });

  test('[common-t770] a server-set field of a required type takes no input and is not checked before the server sets it', () => {
    // A Velo order: the server gives the id and the total; the caller sends the bike only.
    class Order {
      @Field('leyyo.core.PlainText')
      @ServerSet()
      id!: string;
      @Field('leyyo.core.Integer')
      @ServerSet()
      total!: number;
      @Field('leyyo.core.PlainText')
      bikeId!: string;
    }
    const order = parseInput<Order>({ id: 'forged', total: 1, bikeId: 'velo-urban-3' }, Order);
    testMatch.same([order.id, order.total, order.bikeId], [undefined, undefined, 'velo-urban-3']);
    // The other fields are checked as always.
    assert.ok(pathsOf(() => parseInput({ id: 'forged' }, Order)).includes('$.bikeId'));
  });

  test('[common-t771] a @Strict DTO refuses unknown input fields but drops them from an answer', () => {
    const lines = logger.$testCapture();
    // A Velo bike as the API answers it; the row of the store has a column the API does not show.
    @Strict()
    class BikeView {
      @Field('leyyo.core.PlainText')
      id!: string;
      @Field('leyyo.core.PlainText')
      model!: string;
    }
    assert.ok(
      pathsOf(() => parseInput({ id: 'b-1', model: 'Urban 3', cost: 410 }, BikeView)).length > 0,
    );
    const answer = cast<BikeView>({ id: 'b-1', model: 'Urban 3', cost: 410 }, BikeView, {
      side: 'output',
    });
    testMatch.same(answer, { id: 'b-1', model: 'Urban 3' });
    assert.ok(
      lines.some(
        (l) =>
          l.message === 'undeclared output fields were dropped' &&
          String(l.fields?.['keys']) === 'cost',
      ),
    );
  });
});

describe('union aliases', () => {
  test('[common-t772] a discriminant picks the member; a wrong one is reported at its field', () => {
    useRecords({
      'velo.pay.Card': {
        fields: { kind: { type: "'card'" }, number: { type: 'string' } },
      },
      'velo.pay.Transfer': {
        fields: { kind: { type: "'transfer'" }, iban: { type: 'string' } },
      },
      'velo.pay.Payment': {
        alias: 'velo.pay.Card | velo.pay.Transfer',
        discriminant: 'kind',
      },
    });
    class Checkout {
      @Field('velo.pay.Payment')
      payment!: Record<string, unknown>;
    }
    testMatch.same(
      parseInput<Checkout>({ payment: { kind: 'transfer', iban: 'TR1', number: 'x' } }, Checkout)
        .payment,
      { kind: 'transfer', iban: 'TR1' },
    );
    testMatch.same(
      pathsOf(() => parseInput({ payment: { kind: 'cash' } }, Checkout)),
      ['$.payment.kind'],
    );
    testMatch.same(
      pathsOf(() => parseInput({ payment: { kind: 'card' } }, Checkout)),
      ['$.payment.number'],
    );
  });

  test('[common-t773] without a discriminant the members are told apart by their keys', () => {
    useRecords({
      'velo.pay.A': { fields: { a: { type: 'string' } } },
      'velo.pay.B': { fields: { b: { type: 'number' } } },
      'velo.pay.AorB': { alias: 'velo.pay.A | velo.pay.B' },
    });
    class Holder {
      @Field('velo.pay.AorB')
      value!: Record<string, unknown>;
    }
    testMatch.same(parseInput<Holder>({ value: { b: 2 } }, Holder).value, { b: 2 });
  });
});

describe('PlainText and Integer', () => {
  test('[common-t774] they cast as text and integer do', () => {
    class Form {
      @Field('leyyo.core.PlainText')
      name!: string;
      @Field('leyyo.core.Integer')
      age!: number;
    }
    const form = parseInput<Form>({ name: '  Ada ', age: '36' }, Form);
    testMatch.same([form.name, form.age], ['Ada', 36]);
    testMatch.same([...pathsOf(() => parseInput({ name: '  ', age: 1.5 }, Form))].sort(), [
      '$.age',
      '$.name',
    ]);
  });

  test('[common-t775] their options come from the record and are checked', () => {
    useRecords({
      'velo.fmt.Person': {
        fields: {
          name: { type: 'leyyo.core.PlainText', options: { max: 3, singleLine: true } },
          age: { type: 'leyyo.core.Integer', options: { min: 18, default: 20 } },
        },
      },
    });
    class Holder {
      @Field('velo.fmt.Person')
      person!: { name: string; age: number };
    }
    testMatch.same(parseInput<Holder>({ person: { name: 'Ada' } }, Holder).person.age, 20);
    testMatch.same(
      [...pathsOf(() => parseInput({ person: { name: 'Adam', age: 10 } }, Holder))].sort(),
      ['$.person.age', '$.person.name'],
    );
  });
});

describe('the options of a format in a @Field', () => {
  /** What a field is made of: its type, its rules with their options and its pipes. */
  const recordOf = (cls: abstract new () => unknown): unknown =>
    fieldsOf(cls).map((f) => ({
      name: f.name,
      type: formatType(f.node),
      validators: f.validators.map((v) => [v.spec.fqn, v.scope, v.options]),
      pipes: [...f.pipes].map(([mode, list]) => [mode, list.map((p) => p.spec.fqn)]),
    }));

  test('[common-t1652] an object argument gives the same field as the interface form', () => {
    useRecords({
      'velo.opts.Page': {
        fields: {
          limit: { type: 'leyyo.core.Integer', options: { min: 1, max: 100, default: 2 } },
          name: { type: 'leyyo.core.PlainText', options: { max: 3, singleLine: true } },
        },
      },
    });
    @Infer()
    @Fqn('velo.opts.Page')
    class Recorded {}
    class Written {
      @Field('leyyo.core.Integer<{ min: 1, max: 100, default: 2 }>')
      limit!: number;
      @Field("leyyo.core.PlainText<{ 'max': 3, singleLine: true, }>")
      name!: string;
    }
    testMatch.same(recordOf(Written), recordOf(Recorded));
    testMatch.same(
      [
        parseInput<Written>({ name: 'Ada' }, Written).limit,
        parseInput<Written>({ name: 'Ada' }, Recorded).limit,
      ],
      [2, 2],
    );
    for (const cls of [Written, Recorded]) {
      testMatch.same([...pathsOf(() => parseInput({ name: 'Adam', limit: 0 }, cls))].sort(), [
        '$.limit',
        '$.name',
      ]);
    }
  });

  test('[common-t1653] the options take numbers, strings, booleans, null, nested objects and arrays', () => {
    defineValidator<unknown>({
      fqn: 'velo.opts.Shape',
      message: 'Wrong shape',
      primitive: 'string',
      check: () => undefined,
    });
    class Holder {
      @Field(
        "velo.opts.Shape<{ n: -2.5, i: 10, s: 'a \\'b\\'', d: \"c\", t: true, f: false, z: null, o: { deep: [1, 'two', { k: [] }, [false]] }, e: {} }>",
      )
      value!: string;
    }
    const [field] = fieldsOf(Holder);
    assert.equal(formatType(field?.node ?? refType('none')), 'velo.opts.Shape');
    testMatch.same(field?.validators.find((v) => v.spec.fqn === 'velo.opts.Shape')?.options, {
      n: -2.5,
      i: 10,
      s: "a 'b'",
      d: 'c',
      t: true,
      f: false,
      z: null,
      o: { deep: [1, 'two', { k: [] }, [false]] },
      e: {},
    });
  });

  test('[common-t1654] an object argument anywhere but the whole type, or a bad value, is a developer error', () => {
    const reasonOf = (type: string): unknown => {
      const error = testTool.errorOf(
        () =>
          class Holder {
            @Field(type)
            value!: unknown;
          },
      );
      assert.ok(error instanceof DeveloperError);
      assert.equal(error.code, 'leyyo.core.dto.invalid-type');
      return [error.params['column'], error.params['reason']];
    };
    const misplaced =
      'an object argument is taken only as the options of the whole type, as in leyyo.core.Integer<{ default: 2 }>';
    testMatch.same(reasonOf('List<leyyo.core.Integer<{ min: 1 }>>'), [25, misplaced]);
    testMatch.same(reasonOf('leyyo.core.Integer<{ min: 1 }> | undefined'), [20, misplaced]);
    testMatch.same(reasonOf('leyyo.core.Integer<{ min: 1 }, string>'), [
      30,
      'the options of a format are its only argument',
    ]);
    testMatch.same(reasonOf('leyyo.core.Integer<{ min: one }>'), [
      27,
      'an option value is a string, a number, true, false, null, an object or an array, not "one"',
    ]);
    testMatch.same(reasonOf('leyyo.core.Integer<{ min: 1, min: 2 }>'), [
      30,
      'the option "min" is written twice',
    ]);
    testMatch.same(reasonOf('leyyo.core.Integer<{ min: 1 >'), [29, 'expected "}" but found ">"']);
    testMatch.same(reasonOf('leyyo.core.Integer<{ 1: 2 }>'), [
      22,
      'expected an option name but found "1"',
    ]);
    // A type given to cast or a check takes no options: they belong to a field.
    const error = testTool.errorOf(() => cast(5, 'leyyo.core.Integer<{ min: 1 }>'));
    assert.ok(error instanceof TypeSyntaxError);
    assert.equal(
      error.params['reason'],
      'an object argument is the options of a format; only @Field and the type records take it',
    );
  });
});

describe('files of packages and of the application', () => {
  test('[common-t776] a merged file of the application is the only file read', () => {
    const file = useRecords({ 'velo.app.Only': { fields: { a: { type: 'string' } } } });
    writeFileSync(
      file,
      JSON.stringify({
        version: 1,
        package: { name: 'app' },
        merged: true,
        types: { 'velo.app.Only': { fields: { a: { type: 'string' } } } },
      }),
    );
    typeRecords.$testReset();
    assert.ok(typeRecords.find('velo.app.Only') !== undefined);
  });

  test('[common-t777] LIFECYCLE_SHOULD_WARM_UP_TYPES reads the files at the start', async () => {
    useRecords({}, 2);
    const start = async (env: Record<string, string>): Promise<unknown> => {
      config.$testReset();
      config.load({ sources: [testTool.source(env, 'env')] });
      typeRecords.$testReset();
      const lifecycle = new Lifecycle({
        container: new Container({ classes: [] }),
        registry: new Registry(),
      });
      try {
        await lifecycle.start();
        await lifecycle.stop();
        return undefined;
      } catch (e) {
        return e;
      }
    };
    // Off by default: the broken file is read only at the first lookup.
    assert.equal(await start({}), undefined);
    const error = await start({ LIFECYCLE_SHOULD_WARM_UP_TYPES: 'true' });
    assert.ok(error instanceof DeveloperError);
    assert.equal(error.code, 'leyyo.core.types.version');
  });

  test('[common-t1447] a tag whose FQN no module defines stops the start, naming the field and the FQN', async () => {
    useRecords({
      'velo.app.Invoice': {
        fields: { vat: { type: 'number', rules: [{ fqn: 'foobar.Missing', options: 1 }] } },
      },
    });
    config.load({ sources: [testTool.source({ LIFECYCLE_SHOULD_WARM_UP_TYPES: 'true' }, 'env')] });
    const lifecycle = new Lifecycle({
      container: new Container({ classes: [] }),
      registry: new Registry(),
    });
    const error = await lifecycle.start().then(
      () => undefined,
      (e: unknown) => e,
    );
    assert.ok(error instanceof DeveloperError);
    testMatch.like(error, {
      code: 'leyyo.core.types.unknown-rule',
      params: { field: 'velo.app.Invoice.vat', rule: 'foobar.Missing' },
    });
  });

  test('[common-t1448] a class tag whose FQN no module defines stops the start too', async () => {
    useRecords({
      'velo.app.Pay': { fields: { a: { type: 'string' } }, rules: [{ fqn: 'foobar.Gone' }] },
    });
    config.load({ sources: [testTool.source({ LIFECYCLE_SHOULD_WARM_UP_TYPES: 'true' }, 'env')] });
    const lifecycle = new Lifecycle({
      container: new Container({ classes: [] }),
      registry: new Registry(),
    });
    const error = await lifecycle.start().then(
      () => undefined,
      (e: unknown) => e,
    );
    testMatch.like(error, {
      code: 'leyyo.core.types.unknown-rule',
      params: { class: 'velo.app.Pay', rule: 'foobar.Gone' },
    });
  });
});

describe('types-only packages', () => {
  /** An application file that refers to `@acme/orders-types`, installed next to it at `version`. */
  function useReferred(version: string): void {
    const file = useRecords({ 'velo.app.Cart': { fields: { a: { type: 'string' } } } });
    const root = join(file, '..', '..');
    writeFileSync(
      file,
      JSON.stringify({
        version: 1,
        package: { name: 'app' },
        packages: { 'velo.orders': '@acme/orders-types' },
        versions: { '@acme/orders-types': '2.1.0' },
        types: {
          'velo.app.Cart': { fields: { a: { type: 'string' } } },
          'velo.orders.Order': { fields: { mine: { type: 'string' } } },
        },
      }),
    );
    const dir = join(root, 'node_modules', '@acme', 'orders-types');
    mkdirSync(join(dir, 'dist', 'assets', 'leyyo'), { recursive: true });
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({ name: '@acme/orders-types', version }),
    );
    writeFileSync(
      join(dir, 'dist', 'assets', 'leyyo', 'types.json'),
      JSON.stringify({
        version: 1,
        package: { name: '@acme/orders-types' },
        packages: {},
        types: {
          'velo.orders.Order': { fields: { theirs: { type: 'string' } } },
          'velo.orders.Line': { fields: { qty: { type: 'number' } } },
        },
      }),
    );
    typeRecords.$testReset();
  }

  test('[common-t778] a package that never registers is found from the package that refers to it', () => {
    useReferred('2.3.0');
    testMatch.same(Object.keys(typeRecords.find('velo.orders.Line')?.fields ?? {}), ['qty']);
    // The referring layers keep their own records of the same FQN.
    testMatch.same(Object.keys(typeRecords.find('velo.orders.Order')?.fields ?? {}), ['mine']);
  });

  test('[common-t779] a package of another major version than the file was written against is a developer warning', () => {
    const lines = logger.$testCapture();
    const major = (): typeof lines =>
      lines.filter((l) => l.error?.code === 'leyyo.core.types.major.differs');
    useReferred('2.3.0');
    typeRecords.warmUp();
    assert.equal(major().length, 0);
    useReferred('3.0.0');
    typeRecords.warmUp();
    testMatch.like(major(), [
      {
        level: 'warn',
        error: {
          name: 'DeveloperWarning',
          params: {
            package: '@acme/orders-types',
            installed: '3.0.0',
            expected: '2.1.0',
            referredBy: 'app',
            fix: testMatch.text(/^Install a 2\.x version of @acme\/orders-types/),
          },
        },
      },
    ]);
  });
});

describe('readers of shapes', () => {
  test('[common-t780] classOfNode gives the class of a shape, so readers read its fields', () => {
    useRecords({ 'velo.read.Note': { fields: { text: { type: 'string' } } } });
    const cls = classOfNode(refType('velo.read.Note'));
    assert.ok(cls !== undefined);
    testMatch.same(
      fieldsOf(cls).map((f) => f.name),
      ['text'],
    );
    assert.equal(classOfNode(refType('velo.read.Missing')), undefined);
  });
});
