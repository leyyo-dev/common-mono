import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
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

describe('[53.5] shapes', () => {
  test('[53.5.1] an interface named by its FQN casts to a plain object of its fields', () => {
    useRecords({
      'com.acme.shape.CreateOrder': {
        fields: { id: { type: 'string' }, total: { type: 'number' } },
      },
    });
    class Request {
      @Field('com.acme.shape.CreateOrder') body!: { id: string; total: number };
    }
    const body = parseInput<Request>({ body: { id: 'a', total: 2, extra: true } }, Request).body;
    assert.equal(Object.getPrototypeOf(body), Object.prototype);
    testMatch.same(body, { id: 'a', total: 2 });
    testMatch.same(
      pathsOf(() => parseInput({ body: { id: 'a', total: 'x' } }, Request)),
      ['$.body.total'],
    );
  });

  test('[53.5.2] defineShape adds what the type cannot say', () => {
    useRecords({
      'com.acme.shape.Account': {
        fields: { name: { type: 'string' }, password: { type: 'string' } },
      },
    });
    defineShape<{ name: string; password: string }>('com.acme.shape.Account', {
      password: [Exclude()],
    });
    const shape = shapeClassOf('com.acme.shape.Account');
    assert.ok(shape !== undefined);
    testMatch.same(
      fieldsOf(shape).map((f) => [f.name, f.exclude]),
      [
        ['name', false],
        ['password', true],
      ],
    );
  });

  test('[53.5.3] defineShape without an FQN, after a use, or twice is a developer error', () => {
    useRecords({ 'com.acme.shape.Used': { fields: { a: { type: 'string' } } } });
    assert.equal(
      testTool.codeOf(() => {
        defineShape<{ a: string }>({ a: [] });
      }),
      'leyyo.core.shape.no-fqn',
    );
    shapeClassOf('com.acme.shape.Used');
    assert.equal(
      testTool.codeOf(() => {
        defineShape<{ a: string }>('com.acme.shape.Used', { a: [] });
      }),
      'leyyo.core.shape.late',
    );
    defineShape<{ a: string }>('com.acme.shape.Twice', { a: [] });
    assert.equal(
      testTool.codeOf(() => {
        defineShape<{ a: string }>('com.acme.shape.Twice', { a: [] });
      }),
      'leyyo.core.shape.repeated',
    );
  });

  test('[53.5.4] fieldsOfNode reads the fields of a class or a shape', () => {
    useRecords({ 'com.acme.shape.Reader': { fields: { a: { type: 'string' } } } });
    testMatch.same(
      fieldsOfNode(refType('com.acme.shape.Reader'))?.map((f) => f.name),
      ['a'],
    );
    testMatch.same(
      fieldsOfNode(refType('com.acme.ops.Line'))?.map((f) => f.name),
      ['sku', 'quantity'],
    );
    assert.equal(fieldsOfNode(refType('string')), undefined);
  });
});

/** A validator that checks a whole object: at least one of the keys has a value. */
const HasAny = defineValidator<readonly string[]>({
  fqn: 'com.acme.test.HasAny',
  targets: ['field', 'class'],
  message: 'Needs one of {{keys}}',
  check: (value, keys) =>
    keys.some((k) => (value as Record<string, unknown> | undefined)?.[k] !== undefined)
      ? undefined
      : { keys: keys.join(', ') },
});

describe('[53.6] class-level rules', () => {
  test('[53.6.1] a validator with the class target checks the whole input of the DTO', () => {
    @HasAny(['email', 'phone'])
    class Contact {
      @Field('string | undefined') email?: string;
      @Field('string | undefined') phone?: string;
    }
    testMatch.same(parseInput<Contact>({ phone: '1' }, Contact).phone, '1');
    testMatch.same(
      pathsOf(() => parseInput({}, Contact)),
      ['$'],
    );
    testMatch.same(
      classRulesOf(Contact).map((r) => r.spec.fqn),
      ['com.acme.test.HasAny'],
    );
  });

  test('[53.6.2] the rules of a record check the whole value of a shape', () => {
    useRecords({
      'com.acme.shape.Reach': {
        fields: { email: { type: 'string | undefined' }, phone: { type: 'string | undefined' } },
        rules: [{ fqn: 'com.acme.test.HasAny', options: ['email', 'phone'] }],
      },
    });
    class Request {
      @Field('com.acme.shape.Reach') reach!: object;
    }
    testMatch.same(
      pathsOf(() => parseInput({ reach: {} }, Request)),
      ['$.reach'],
    );
  });

  test('[53.6.3] a validator without the class target cannot be put on a class', () => {
    assert.equal(
      testTool.codeOf(() => {
        @Url()
        class Wrong {}
        return Wrong;
      }),
      'leyyo.core.decorator.invalid-target',
    );
  });
});

describe('[53.7] undeclared fields, limits and marks', () => {
  test('[53.7.1] by default undeclared fields are dropped and logged by key, once a minute', () => {
    const lines = logger.$testCapture();
    class Plain {
      @Field('string') name!: string;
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

  test('[53.7.2] @AllowExtraProperties keeps them, @Strict and extra reject refuse them', () => {
    @AllowExtraProperties()
    class Open {
      @Field('string') name!: string;
    }
    @Strict()
    class Closed {
      @Field('string') name!: string;
    }
    @Dto({ extra: 'reject' })
    class Rejecting {
      @Field('string') name!: string;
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

  test('[53.7.3] the application default and the marker of a record decide the rest', () => {
    useRecords({
      'com.acme.limits.Loose': { extra: 'allow', fields: { a: { type: 'string' } } },
    });
    class Plain {
      @Field('string') name!: string;
    }
    testMatch.same(
      pathsOf(() => parseInput({ name: 'a', x: 1 }, Plain, { extra: 'reject' })),
      ['$.x'],
    );
    class Holder {
      @Field('com.acme.limits.Loose') loose!: Record<string, unknown>;
    }
    testMatch.same(parseInput<Holder>({ loose: { a: 'b', c: 1 } }, Holder).loose, {
      a: 'b',
      c: 1,
    });
  });

  test('[53.7.4] too many items or keys are reported, never walked', () => {
    class Bulk {
      @Field('number[]') items!: number[];
      @Field('Record<string, number>') map!: Record<string, number>;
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

  test('[53.7.5] a server-set field ignores its input value', () => {
    class Item {
      @ServerSet() @Field('string | undefined') id?: string;
      @Field('string') name!: string;
    }
    const item = parseInput<Item>({ id: 'forged', name: 'a' }, Item);
    testMatch.same([item.id, item.name], [undefined, 'a']);
    useRecords({
      'com.acme.limits.Row': {
        fields: { id: { type: 'string | undefined', serverSet: true }, name: { type: 'string' } },
      },
    });
    class Holder {
      @Field('com.acme.limits.Row') row!: { id?: string; name: string };
    }
    testMatch.same(parseInput<Holder>({ row: { id: 'x', name: 'n' } }, Holder).row, {
      id: undefined,
      name: 'n',
    });
  });

  test('[53.7.6] a format default fills a missing value; a secret is masked in logs', () => {
    useRecords({
      'com.acme.limits.Page': {
        fields: {
          limit: { type: 'number', options: { default: 10 } },
          token: { type: 'string | undefined', secret: true },
        },
      },
    });
    class Holder {
      @Field('com.acme.limits.Page') page!: { limit: number; token?: string };
    }
    testMatch.same(parseInput<Holder>({ page: {} }, Holder).page.limit, 10);
    const shape = shapeClassOf('com.acme.limits.Page');
    assert.ok(shape !== undefined);
    testMatch.same(
      fieldsOf(shape)
        .find((f) => f.name === 'token')
        ?.pipes.get('log')
        ?.map((p) => p.spec.fqn),
      ['leyyo.core.Secret'],
    );
  });

  test('[53.7.7] a cast of an answer logs its dropped fields as output, apart from the input', () => {
    const lines = logger.$testCapture();
    class Shared {
      @Field('string') name!: string;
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

  test('[53.7.8] a server-set field of a required type takes no input and is not checked before the server sets it', () => {
    // A Velo order: the server gives the id and the total; the caller sends the bike only.
    class Order {
      @Field('leyyo.core.PlainText') @ServerSet() id!: string;
      @Field('leyyo.core.Integer') @ServerSet() total!: number;
      @Field('leyyo.core.PlainText') bikeId!: string;
    }
    const order = parseInput<Order>({ id: 'forged', total: 1, bikeId: 'velo-urban-3' }, Order);
    testMatch.same([order.id, order.total, order.bikeId], [undefined, undefined, 'velo-urban-3']);
    // The other fields are checked as always.
    assert.ok(pathsOf(() => parseInput({ id: 'forged' }, Order)).includes('$.bikeId'));
  });

  test('[53.7.9] a @Strict DTO refuses unknown input fields but drops them from an answer', () => {
    const lines = logger.$testCapture();
    // A Velo bike as the API answers it; the row of the store has a column the API does not show.
    @Strict()
    class BikeView {
      @Field('leyyo.core.PlainText') id!: string;
      @Field('leyyo.core.PlainText') model!: string;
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

describe('[53.8] union aliases', () => {
  test('[53.8.1] a discriminant picks the member; a wrong one is reported at its field', () => {
    useRecords({
      'com.acme.pay.Card': {
        fields: { kind: { type: "'card'" }, number: { type: 'string' } },
      },
      'com.acme.pay.Transfer': {
        fields: { kind: { type: "'transfer'" }, iban: { type: 'string' } },
      },
      'com.acme.pay.Payment': {
        alias: 'com.acme.pay.Card | com.acme.pay.Transfer',
        discriminant: 'kind',
      },
    });
    class Checkout {
      @Field('com.acme.pay.Payment') payment!: Record<string, unknown>;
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

  test('[53.8.2] without a discriminant the members are told apart by their keys', () => {
    useRecords({
      'com.acme.pay.A': { fields: { a: { type: 'string' } } },
      'com.acme.pay.B': { fields: { b: { type: 'number' } } },
      'com.acme.pay.AorB': { alias: 'com.acme.pay.A | com.acme.pay.B' },
    });
    class Holder {
      @Field('com.acme.pay.AorB') value!: Record<string, unknown>;
    }
    testMatch.same(parseInput<Holder>({ value: { b: 2 } }, Holder).value, { b: 2 });
  });
});

describe('[53.9] PlainText and Integer', () => {
  test('[53.9.1] they cast as text and integer do', () => {
    class Form {
      @Field('leyyo.core.PlainText') name!: string;
      @Field('leyyo.core.Integer') age!: number;
    }
    const form = parseInput<Form>({ name: '  Ada ', age: '36' }, Form);
    testMatch.same([form.name, form.age], ['Ada', 36]);
    testMatch.same([...pathsOf(() => parseInput({ name: '  ', age: 1.5 }, Form))].sort(), [
      '$.age',
      '$.name',
    ]);
  });

  test('[53.9.2] their options come from the record and are checked', () => {
    useRecords({
      'com.acme.fmt.Person': {
        fields: {
          name: { type: 'leyyo.core.PlainText', options: { max: 3, singleLine: true } },
          age: { type: 'leyyo.core.Integer', options: { min: 18, default: 20 } },
        },
      },
    });
    class Holder {
      @Field('com.acme.fmt.Person') person!: { name: string; age: number };
    }
    testMatch.same(parseInput<Holder>({ person: { name: 'Ada' } }, Holder).person.age, 20);
    testMatch.same(
      [...pathsOf(() => parseInput({ person: { name: 'Adam', age: 10 } }, Holder))].sort(),
      ['$.person.age', '$.person.name'],
    );
  });
});

describe('[53.10] files of packages and of the application', () => {
  test('[53.10.1] a merged file of the application is the only file read', () => {
    const file = useRecords({ 'com.acme.app.Only': { fields: { a: { type: 'string' } } } });
    writeFileSync(
      file,
      JSON.stringify({
        version: 1,
        package: { name: 'app' },
        merged: true,
        types: { 'com.acme.app.Only': { fields: { a: { type: 'string' } } } },
      }),
    );
    typeRecords.$testReset();
    assert.ok(typeRecords.find('com.acme.app.Only') !== undefined);
  });

  test('[53.10.2] LIFECYCLE_SHOULD_WARM_UP_TYPES reads the files at the start', async () => {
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
});

describe('[53.12] types-only packages', () => {
  /** An application file that refers to `@acme/orders-types`, installed next to it at `version`. */
  function useReferred(version: string): void {
    const file = useRecords({ 'com.acme.app.Cart': { fields: { a: { type: 'string' } } } });
    const root = join(file, '..', '..');
    writeFileSync(
      file,
      JSON.stringify({
        version: 1,
        package: { name: 'app' },
        packages: { 'com.acme.orders': '@acme/orders-types' },
        versions: { '@acme/orders-types': '2.1.0' },
        types: {
          'com.acme.app.Cart': { fields: { a: { type: 'string' } } },
          'com.acme.orders.Order': { fields: { mine: { type: 'string' } } },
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
          'com.acme.orders.Order': { fields: { theirs: { type: 'string' } } },
          'com.acme.orders.Line': { fields: { qty: { type: 'number' } } },
        },
      }),
    );
    typeRecords.$testReset();
  }

  test('[53.12.1] a package that never registers is found from the package that refers to it', () => {
    useReferred('2.3.0');
    testMatch.same(Object.keys(typeRecords.find('com.acme.orders.Line')?.fields ?? {}), ['qty']);
    // The referring layers keep their own records of the same FQN.
    testMatch.same(Object.keys(typeRecords.find('com.acme.orders.Order')?.fields ?? {}), ['mine']);
  });

  test('[53.12.2] a package of another major version than the file was written against is a developer warning', () => {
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

describe('[53.11] readers of shapes', () => {
  test('[53.11.1] classOfNode gives the class of a shape, so readers read its fields', () => {
    useRecords({ 'com.acme.read.Note': { fields: { text: { type: 'string' } } } });
    const cls = classOfNode(refType('com.acme.read.Note'));
    assert.ok(cls !== undefined);
    testMatch.same(
      fieldsOf(cls).map((f) => f.name),
      ['text'],
    );
    assert.equal(classOfNode(refType('com.acme.read.Missing')), undefined);
  });
});
