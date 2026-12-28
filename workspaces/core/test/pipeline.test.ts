import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import type { RuleViolationError } from '@leyyo/core';
import {
  assertType,
  Integer,
  localizeError,
  type ErrorI18nSource,
  PlainText,
  cast,
  classNode,
  classOfNode,
  asl,
  checkRule,
  DeveloperError,
  definePipe,
  dynamic,
  Email,
  fieldsOf,
  Port,
  REMOVE,
  resolveType,
  ruleOf,
  scopeNodeOf,
  Secret,
  Transitions,
  toNode,
  Url,
  defineType,
  defineValidator,
  Dto,
  Field,
  Fqn,
  isType,
  lazyRef,
  List,
  parseInput,
  Pii,
  piiMasker,
  redact,
  transform,
  TypeCheckError,
  TypeMismatchError,
  toErrorResult,
  ValidationError,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';
import { dynamicOptions } from '../src/pipeline/dynamic.ts';

// Internal modules of the sources: the bundled dist/ (`npm run test:dist`) does not export them, and
// a copy of them loaded beside the bundle defines the core's decorators a second time. So they are
// loaded only in the tests of the sources, never by a static import.
const IS_DIST = process.env['LEYYO_TEST_MODE'] === 'dist';

defineType({
  name: 'pipelinetest.Email',
  apply: (value, _args, ctx) =>
    typeof value === 'string' && value.includes('@') ? value : ctx.fail('Email', value),
  mask: (value) => {
    const [user = '', domain = ''] = String(value).split('@');
    return `${user.slice(0, 1)}***@${domain}`;
  },
});

const MinLength = defineValidator<number>({
  fqn: 'pipeline-test.MinLength',
  message: 'Must be at least {{min}} characters',
  check: (value, min) => (String(value).length >= min ? undefined : { min }),
});

const Required = defineValidator({
  fqn: 'pipeline-test.Required',
  message: 'Required',
  runOnEmpty: true,
  check: (value) => (value === undefined || value === null ? {} : undefined),
});

const Trim = definePipe({
  fqn: 'pipeline-test.Trim',
  mode: 'beforeCast',
  transform: (value) => (typeof value === 'string' ? value.trim() : value),
});

const Upper = definePipe({
  fqn: 'pipeline-test.Upper',
  mode: 'afterValidate',
  transform: (value) => (typeof value === 'string' ? value.toUpperCase() : value),
});

const Hide = definePipe({
  fqn: 'pipeline-test.Hide',
  mode: 'response',
  transform: () => '[hidden]',
});

class AddressDto {
  @Field('leyyo.core.PlainText')
  @MinLength(2)
  city!: string;
}

@Fqn('pipeline-test.UserDto')
class UserDto {
  @Field('leyyo.core.PlainText')
  @Trim()
  @MinLength(3)
  @Upper()
  name!: string;
  @Field('leyyo.core.Integer')
  age = 18;
  @Field(AddressDto)
  address!: AddressDto;
  @Field('List<leyyo.core.PlainText>')
  tags!: List<string>;
  @Field('leyyo.core.PlainText | undefined')
  @Required()
  nickname: string | undefined;
}

describe('DTO cast', () => {
  test('[common-t883] builds instances from plain objects, nested DTOs and collections', () => {
    const user = cast<UserDto>(
      { name: 'Ann', address: { city: 'Rome' }, tags: 'a', nickname: 'an' },
      UserDto,
    );
    assert.ok(user instanceof UserDto);
    assert.ok(user.address instanceof AddressDto);
    assert.ok(user.tags instanceof List);
    testMatch.same(user.tags, ['a']);
    // A missing field takes the field initializer as its default.
    assert.equal(user.age, 18);
    assert.equal(isType(user, UserDto), true);
    assert.equal(isType({ name: 'Ann' }, UserDto), false);
    assert.equal(cast('pipeline-test.UserDto', 'string'), 'pipeline-test.UserDto');
  });

  test('[common-t884] reports every wrong field with its path', () => {
    const error = testTool.errorOf(() =>
      cast({ name: 5, age: 'x', address: {}, tags: [] }, UserDto),
    );
    assert.ok(error instanceof TypeCheckError);
    testMatch.same(
      error.items.map((item) => item.path),
      ['$.age', '$.address.city'],
    );
  });

  test('[common-t885] strips unknown fields, or rejects them with @Dto({ extra: "reject" })', () => {
    class Loose {
      @Field('leyyo.core.Integer')
      id!: number;
    }
    @Dto({ extra: 'reject' })
    class Strict {
      @Field('leyyo.core.Integer')
      id!: number;
    }
    testMatch.same(cast({ id: 1, extra: 2 }, Loose), Object.assign(new Loose(), { id: 1 }));
    const error = testTool.errorOf(() => cast({ id: 1, extra: 2 }, Strict)) as TypeCheckError;
    testMatch.like(error.items[0]?.params, { path: '$.extra', reason: 'unknown field' });
  });

  test('[common-t886] subclasses inherit fields; lazy references resolve later', () => {
    class Base {
      @Field('leyyo.core.Integer')
      id!: number;
    }
    class Child extends Base {
      @Field(lazyRef(() => Leaf))
      leaf!: Leaf;
    }
    class Leaf {
      @Field('boolean')
      isOn!: boolean;
    }
    const child = cast<Child>({ id: '1', leaf: { isOn: 'yes' } }, Child);
    assert.equal(child.id, 1);
    assert.equal(child.leaf.isOn, true);
    assert.doesNotThrow(() => {
      assertType(child, Child);
    });
  });

  test('[common-t887] rejects a DTO whose constructor takes parameters, and a private field', () => {
    class WithArgs {
      @Field('leyyo.core.Integer')
      id!: number;
      constructor(readonly seed: number) {}
    }
    assert.equal(
      (testTool.errorOf(() => cast({ id: 1 }, WithArgs)) as DeveloperError).code,
      'leyyo.core.dto.constructor-params',
    );
    assert.throws(
      () => {
        class Hidden {
          @Field('leyyo.core.Integer')
          #id = 0;
          get id(): number {
            return this.#id;
          }
        }
        return Hidden;
      },
      { message: /@Field must be on a public instance field: #id/ },
    );
  });

  test('[common-t888] an undeclared __proto__ of @Dto({ extra: "allow" }) is refused on input; on output an own field, never the prototype', () => {
    @Dto({ extra: 'allow' })
    class Open {
      @Field('leyyo.core.Integer')
      id!: number;
    }
    const input = JSON.parse('{ "id": 1, "__proto__": { "isAdmin": true } }') as object;
    // `Object.assign(target, dto)` of the application would set the prototype of its target.
    assert.throws(
      () => cast(input, Open),
      (e: unknown) =>
        e instanceof TypeCheckError &&
        e.items.some(
          (i) => i.path === '$.__proto__' && i.params['reason'] === 'a key that sets a prototype',
        ),
    );
    const out = cast(input, Open, { side: 'output' });
    assert.ok(out instanceof Open);
    assert.equal(Object.getPrototypeOf(out), Open.prototype);
    assert.equal((out as unknown as { isAdmin?: boolean }).isAdmin, undefined);
    assert.ok(Object.hasOwn(out, '__proto__'));
  });
});

describe('input pipeline', () => {
  test('[common-t889] runs pipes and validators around the cast, in the written order', () => {
    const user = parseInput<UserDto>(
      { name: '  ann ', address: { city: 'Rome' }, tags: [], nickname: 'a' },
      UserDto,
    );
    assert.equal(user.name, 'ANN');
  });

  test('[common-t890] collects type problems and rule violations into one error', () => {
    const error = testTool.errorOf(() =>
      parseInput({ name: ' ab ', age: 'x', address: { city: 'R' }, tags: [] }, UserDto),
    );
    assert.ok(error instanceof ValidationError);
    const items = error.items;
    testMatch.same(
      items.map((item) => [item.constructor.name, item.params['path']]),
      [
        ['TypeMismatchError', '$.age'],
        ['RuleViolationError', '$.name'],
        ['RuleViolationError', '$.address.city'],
        ['RuleViolationError', '$.nickname'],
      ],
    );
    const violation = items[1] as RuleViolationError;
    assert.equal(violation.params['rule'], 'pipeline-test.MinLength');
    assert.equal(violation.params['$code'], undefined);
    assert.equal(violation.message, 'Must be at least 3 characters');
    assert.equal(violation.path, '$.name');
    assert.ok(items[0] instanceof TypeMismatchError);
    assert.equal(error.params['$status'], 422);
  });

  test('[common-t1297] an error answer names the error and its items by their FQNs', () => {
    const thrown = testTool.errorOf(() =>
      parseInput({ name: ' ab ', age: 'x', address: { city: 'R' }, tags: [] }, UserDto),
    );
    const result = toErrorResult(thrown);
    assert.equal(result.ok, false);
    assert.equal(result.status, 422);
    assert.equal(result.body.name, 'leyyo.core.ValidationError');
    testMatch.same(
      (result.body.items ?? []).map((item) => item.name),
      [
        'leyyo.core.TypeMismatchError',
        'leyyo.core.RuleViolationError',
        'leyyo.core.RuleViolationError',
        'leyyo.core.RuleViolationError',
      ],
    );
    const castError = testTool.errorOf(() => cast(1.5, 'leyyo.core.Integer'));
    assert.ok(castError instanceof TypeCheckError);
    const castJson = castError.toPublicJSON();
    assert.equal(castJson.name, 'leyyo.core.TypeCheckError');
    assert.equal(castJson.items?.[0]?.name, 'leyyo.core.TypeMismatchError');
  });

  test('[common-t891] a pipe that throws is a developer error', () => {
    const Broken = definePipe({
      fqn: 'pipeline-test.Broken',
      mode: 'beforeValidate',
      transform: () => {
        throw new Error('bug');
      },
    });
    class Target {
      @Field('leyyo.core.PlainText')
      @Broken()
      value!: string;
    }
    const error = testTool.errorOf(() => parseInput({ value: 'x' }, Target)) as DeveloperError;
    assert.ok(error instanceof DeveloperError);
    assert.equal(error.code, 'leyyo.core.pipe.failed');
  });
});

class ContactDto {
  @Field('pipelinetest.Email')
  @Pii()
  email!: string;
  @Field('List<pipelinetest.Email>')
  @Pii()
  others!: List<string>;
  @Field('leyyo.core.PlainText')
  @Pii({ mask: 'partial' })
  phone!: string;
  @Field('leyyo.core.PlainText')
  @Pii()
  secret!: string;
  @Field('leyyo.core.PlainText')
  @Pii({ mask: 'remove' })
  token!: string;
  @Field('pipelinetest.Email')
  plain!: string;
  @Field('leyyo.core.PlainText')
  @Hide()
  note!: string;
}

describe('PII and output modes', () => {
  const contact = cast<ContactDto>(
    {
      email: 'jane@x.com',
      others: ['bob@y.com'],
      phone: '+905551234567',
      secret: 's3cret',
      token: 'abc',
      plain: 'joe@z.com',
      note: 'n',
    },
    ContactDto,
  );

  test('[common-t892] masks @Pii fields by their type, by an explicit mask, or removes them', () => {
    const logged = redact(contact) as Record<string, unknown>;
    assert.ok(logged instanceof ContactDto);
    assert.equal(logged.email, 'j***@x.com');
    testMatch.same(logged.others, ['b***@y.com']);
    assert.ok(logged.others instanceof List);
    assert.equal(logged.phone, '*********4567');
    assert.equal(logged.secret, '***');
    assert.equal(Object.hasOwn(logged, 'token'), false);
    // A type with a mask masks its field also without @Pii.
    assert.equal(logged.plain, 'j***@z.com');
    // The input is not changed.
    assert.equal(contact.email, 'jane@x.com');
  });

  test('[common-t893] runs only the pipes of the requested mode, through nested values', () => {
    const wrapped = { contacts: [contact], when: new Date(0) };
    const sent = transform(wrapped, 'response') as { contacts: ContactDto[]; when: Date };
    assert.equal(sent.contacts[0]?.note, '[hidden]');
    assert.equal(sent.contacts[0].email, 'jane@x.com');
    assert.equal(sent.when, wrapped.when);
  });

  test('[common-t894] copies circular references once', () => {
    const node: Record<string, unknown> = { name: 'a' };
    node['self'] = node;
    const copied = redact(node) as Record<string, unknown>;
    assert.notEqual(copied, node);
    assert.equal(copied['self'], copied);
  });

  test('[common-t895] masks by the mask of a validator: its format type or the decorator', () => {
    class PersonDto {
      @Field('leyyo.core.Email')
      @Pii()
      email!: string;
      @Field('leyyo.core.PlainText')
      @Email()
      @Pii()
      backupEmail!: string;
      @Field('leyyo.core.PlainText[]')
      @Email.items()
      @Pii()
      others!: string[];
      @Field('leyyo.core.Email')
      @Pii({ mask: 'full' })
      hidden!: string;
      @Field('leyyo.core.Email')
      shown!: string;
    }
    const person = cast<PersonDto>(
      {
        email: 'Emma.Clark@mail.example',
        backupEmail: 'emma@velo.example',
        others: ['liam@mail.example', 'x@mail.example'],
        hidden: 'noah@mail.example',
        shown: 'olivia@mail.example',
      },
      PersonDto,
    );
    testMatch.like(redact(person), {
      email: 'E***@mail.example',
      backupEmail: 'e***@velo.example',
      others: ['l***@mail.example', 'x***@mail.example'],
      hidden: '***',
      // A format with a mask masks its field also without @Pii.
      shown: 'o***@mail.example',
    });
  });

  test('[common-t896] piiMasker keeps only what a reader needs', () => {
    assert.equal(piiMasker.full(), '***');
    assert.equal(piiMasker.last('+905550100000'), '*********0000');
    assert.equal(piiMasker.last('1234'), '***');
    assert.equal(piiMasker.last(4242424242424242, 4), '************4242');
    assert.equal(piiMasker.ends('GB82WEST12345698765432', 2, 4), 'GB****************5432');
    assert.equal(piiMasker.ends('GB8254', 2, 4), '***');
    assert.equal(piiMasker.email('emma@mail.example'), 'e***@mail.example');
    assert.equal(piiMasker.email('no-at-sign'), '***');
    assert.equal(piiMasker.email('@mail.example'), '***');
  });

  test('[common-t897] masks a field of personal data without @Pii; none keeps it, plain text stays', () => {
    class OrderDto {
      @Field('leyyo.core.PlainText')
      @Email()
      contact!: string;
      @Field('leyyo.core.Email')
      @Pii({ mask: 'none' })
      supportDesk!: string;
      @Field('leyyo.core.PlainText')
      note!: string;
    }
    const order = cast<OrderDto>(
      { contact: 'emma@mail.example', supportDesk: 'help@velo.example', note: 'ring twice' },
      OrderDto,
    );
    testMatch.like(redact(order), {
      contact: 'e***@mail.example',
      supportDesk: 'help@velo.example',
      note: 'ring twice',
    });
    // The answer keeps them all.
    testMatch.like(transform(order, 'response'), { contact: 'emma@mail.example' });
  });
});

describe('masks of collections, unions and records', () => {
  test('[common-t898] masks items of collections and records by the item type', () => {
    class Book {
      @Field('pipelinetest.Email | undefined')
      @Pii()
      owner: string | undefined;
      @Field('pipelinetest.Email[]')
      @Pii()
      readers!: string[];
      @Field('Record<leyyo.core.PlainText, pipelinetest.Email>')
      @Pii()
      byRole!: Record<string, string>;
      @Field('Set<leyyo.core.PlainText>')
      @Pii()
      codes!: Set<string>;
      @Field('Map<leyyo.core.PlainText, leyyo.core.PlainText>')
      @Pii({ mask: 'partial' })
      pins!: Map<string, string>;
      @Field('leyyo.core.PlainText')
      @Pii({ mask: 'partial' })
      short!: string;
    }
    const book = cast<Book>(
      {
        owner: 'ann@a.com',
        readers: ['bo@b.com'],
        byRole: { admin: 'cy@c.com' },
        codes: ['x', 'y'],
        pins: { a: '123456' },
        short: 'abc',
      },
      Book,
    );
    const logged = redact(book) as Book;
    assert.equal(logged.owner, 'a***@a.com');
    testMatch.same(logged.readers, ['b***@b.com']);
    testMatch.same(logged.byRole, { admin: 'c***@c.com' });
    testMatch.same(logged.codes, new Set(['***']));
    testMatch.same(logged.pins, new Map([['a', '**3456']]));
    assert.equal(logged.short, '***');
  });

  test('[common-t899] copies sets and maps that hold DTOs', () => {
    const contact = cast<ContactDto>(
      {
        email: 'x@y.com',
        others: [],
        phone: '1',
        secret: 's',
        token: 't',
        plain: 'p@q.com',
        note: 'n',
      },
      ContactDto,
    );
    const logged = redact({ set: new Set([contact]), map: new Map([['c', contact]]) }) as {
      set: Set<ContactDto>;
      map: Map<string, ContactDto>;
    };
    assert.equal([...logged.set][0]?.email, 'x***@y.com');
    assert.equal(logged.map.get('c')?.email, 'x***@y.com');
  });
});

describe('rule definitions', () => {
  test('[common-t900] validate checks the options where a validator or a pipe is used', () => {
    const MaxLength = defineValidator<number>({
      fqn: 'pipeline-test.MaxLength',
      message: 'Must be at most {{max}} characters',
      check: (value, max) => (String(value).length <= max ? undefined : { max }),
      validate: (max) => {
        if (!Number.isInteger(max) || max < 0) {
          throw new DeveloperError('pipeline-test.max-length.invalid', { max });
        }
      },
    });
    const Pad = definePipe<number>({
      fqn: 'pipeline-test.Pad',
      mode: 'beforeCast',
      transform: (value, width) => (typeof value === 'string' ? value.padEnd(width, '.') : value),
      validate: (width) => {
        if (width < 1) {
          throw new DeveloperError('pipeline-test.pad.invalid', { width });
        }
      },
    });
    const bad = testTool.errorOf(() => MaxLength(-1)) as DeveloperError;
    assert.ok(bad instanceof DeveloperError);
    assert.equal(bad.code, 'pipeline-test.max-length.invalid');
    assert.equal(
      (testTool.errorOf(() => Pad(0)) as DeveloperError).code,
      'pipeline-test.pad.invalid',
    );
    class Target {
      @Field('leyyo.core.PlainText')
      @MaxLength(5)
      @Pad(3)
      name!: string;
    }
    assert.equal(parseInput<Target>({ name: 'a' }, Target).name, 'a..');
  });

  test('[common-t901] classOfNode gives the class a type node names', () => {
    assert.equal(classOfNode(classNode(AddressDto)), AddressDto);
    assert.equal(classOfNode({ kind: 'ref', name: 'pipeline-test.Unknown', args: [] }), undefined);
  });
});

describe('rule scopes', () => {
  test('[common-t902] a validator checks every item, key or value, with its path', () => {
    class Target {
      @Field('leyyo.core.PlainText[]')
      @MinLength.items(2)
      tags!: string[];
      @Field('Set<leyyo.core.PlainText>')
      @MinLength.items(2)
      codes!: Set<string>;
      @Field('Map<leyyo.core.PlainText, leyyo.core.PlainText>')
      @MinLength.keys(2)
      @MinLength.values(3)
      labels!: Map<string, string>;
      @Field('Record<leyyo.core.PlainText, leyyo.core.PlainText>')
      @MinLength.values(3)
      notes!: Record<string, string>;
    }
    const error = testTool.errorOf(() =>
      parseInput(
        {
          tags: ['ab', 'a'],
          codes: ['x', 'yy'],
          labels: { a: 'abc', bb: 'b' },
          notes: { first: 'ok' },
        },
        Target,
      ),
    ) as ValidationError;
    assert.ok(error instanceof ValidationError);
    const paths = (error.items as RuleViolationError[]).map((e) => e.path);
    testMatch.same(paths, [
      '$.tags[1]',
      '$.codes[0]',
      '$.labels(k:0)',
      '$.labels.bb',
      '$.notes.first',
    ]);
    const ok = parseInput<Target>(
      { tags: ['ab'], codes: ['yy'], labels: { aa: 'abc' }, notes: { n: 'abc' } },
      Target,
    );
    assert.equal(ok.labels.get('aa'), 'abc');
  });

  test('[common-t903] a scope and the value itself are separate rules on one field', () => {
    class Target {
      @Field('leyyo.core.PlainText[]')
      @MinLength(2)
      @MinLength.items(3)
      tags!: string[];
    }
    testMatch.same(parseInput<Target>({ tags: ['abc', 'def'] }, Target).tags, ['abc', 'def']);
    const error = testTool.errorOf(() =>
      parseInput({ tags: ['abc', 'de'] }, Target),
    ) as ValidationError;
    testMatch.same(
      (error.items as RuleViolationError[]).map((e) => e.path),
      ['$.tags[1]'],
    );
    const validators = fieldsOf(Target)[0]?.validators ?? [];
    testMatch.same(
      validators.map((v) => [v.scope, v.options]),
      [
        ['self', 2],
        ['items', 3],
      ],
    );
  });

  test('[common-t904] a pipe changes every item and keeps the kind of the collection', () => {
    class Target {
      @Field('List<leyyo.core.PlainText>')
      @Trim.items()
      @Upper.items()
      tags!: List<string>;
      @Field('Set<leyyo.core.PlainText> | undefined')
      @Upper.items()
      codes: Set<string> | undefined;
      @Field('Record<leyyo.core.PlainText, leyyo.core.PlainText>')
      @Upper.keys()
      @Hide.values()
      notes!: Record<string, string>;
    }
    const value = parseInput<Target>({ tags: [' a ', 'b'], notes: { x: 'secret' } }, Target);
    assert.ok(value.tags instanceof List);
    testMatch.same([...value.tags], ['A', 'B']);
    assert.equal(value.codes, undefined);
    testMatch.same(Object.keys(value.notes), ['X']);
    testMatch.same(
      parseInput<Target>({ tags: [], codes: ['q'], notes: {} }, Target).codes,
      new Set(['Q']),
    );
    testMatch.like(transform(value, 'response'), { notes: { X: '[hidden]' } });
  });

  test('[common-t905] REMOVE leaves the item out; @Pii.items masks each item', () => {
    const DropEmpty = definePipe({
      fqn: 'pipeline-test.DropEmpty',
      mode: 'response',
      transform: (value) => (value === '' ? REMOVE : value),
    });
    class Target {
      @Field('string[]')
      @DropEmpty.items()
      tags!: string[];
      @Field('string[]')
      @Pii.items({ mask: 'partial' })
      phones!: string[];
    }
    const value = parseInput<Target>({ tags: ['a', '', 'b'], phones: ['5551234567'] }, Target);
    testMatch.like(transform(value, 'response'), { tags: ['a', 'b'] });
    testMatch.like(redact(value), { phones: ['******4567'] });
  });

  test('[common-t906] a scope the field has not, or the rule does not allow, fails as the class is defined', () => {
    class Target {
      @Field('leyyo.core.PlainText')
      @MinLength.items(2)
      name!: string;
    }
    const mismatch = testTool.errorOf(() => fieldsOf(Target)) as DeveloperError;
    assert.equal(mismatch.code, 'leyyo.core.rule.scope-mismatch');
    testMatch.like(mismatch.params, { scope: 'items', type: 'leyyo.core.PlainText' });
    class Keyed {
      @Field('leyyo.core.PlainText[]')
      @MinLength.keys(2)
      tags!: string[];
    }
    assert.equal(
      (testTool.errorOf(() => fieldsOf(Keyed)) as DeveloperError).code,
      'leyyo.core.rule.scope-mismatch',
    );
    assert.equal(
      (testTool.errorOf(() => Secret.items()) as DeveloperError).code,
      'leyyo.core.rule.scope-not-allowed',
    );
  });

  test('[common-t907] scopeNodeOf gives the type a scope sees', () => {
    testMatch.same(
      scopeNodeOf(toNode('leyyo.core.PlainText[] | undefined'), 'items'),
      toNode('leyyo.core.PlainText'),
    );
    testMatch.same(
      scopeNodeOf(toNode('Map<leyyo.core.Integer, date>'), 'keys'),
      toNode('leyyo.core.Integer'),
    );
    testMatch.same(
      scopeNodeOf(toNode('Record<leyyo.core.PlainText, date>'), 'values'),
      toNode('date'),
    );
    assert.equal(
      scopeNodeOf(toNode('leyyo.core.PlainText | leyyo.core.Integer'), 'items'),
      undefined,
    );
    testMatch.same(
      scopeNodeOf(toNode('leyyo.core.PlainText'), 'self'),
      toNode('leyyo.core.PlainText'),
    );
  });
});

describe('named properties', () => {
  test('[common-t908] built-in and choice types give their JSON Schema', () => {
    const schemaOf = (name: string): unknown =>
      resolveType(name).properties?.['json-schema']?.([], { direction: 'input' });
    testMatch.same(schemaOf('date'), { type: 'string', format: 'date-time' });
    testMatch.same(schemaOf('leyyo.core.PlainText'), { type: 'string', minLength: 1 });
    testMatch.same(schemaOf('Set'), { type: 'array', uniqueItems: true });
    testMatch.same(schemaOf('Record'), { type: 'object' });
    assert.equal(schemaOf('symbol'), undefined);
    defineType({
      name: 'pipeline-test.Plain',
      apply: (value) => value,
    });
    assert.equal(schemaOf('pipeline-test.Plain'), undefined);
  });

  test('[common-t909] validators and pipes give theirs with the field, the scope and the type they see', () => {
    const MaxItems = defineValidator<number>({
      fqn: 'pipeline-test.MaxItems',
      message: 'At most {{max}}',
      check: (value, max) => (Array.isArray(value) && value.length > max ? { max } : undefined),
      properties: {
        'json-schema': (max, ctx) =>
          ctx.scope === 'self' ? { maxItems: max } : { maxLength: max, field: ctx.field },
      },
    });
    class Target {
      @Field('leyyo.core.Integer')
      @Port()
      port!: number;
      @Field('leyyo.core.PlainText[]')
      @MaxItems(2)
      @MaxItems.items(5)
      @Url.items()
      urls!: string[];
      @Field('leyyo.core.PlainText')
      @Email()
      @Secret()
      email!: string;
    }
    const propertiesOf = (name: string): unknown[] => {
      const field = fieldsOf(Target).find((f) => f.name === name);
      if (field === undefined) {
        return [];
      }
      return [...field.validators, ...[...field.pipes.values()].flat()].map((rule) =>
        (
          rule.spec.properties?.['json-schema'] as
            ((options: unknown, ctx: object) => unknown) | undefined
        )?.(rule.options, {
          direction: 'input',
          owner: Target,
          field: name,
          scope: rule.scope,
          node: scopeNodeOf(field.node, rule.scope),
        }),
      );
    };
    testMatch.same(propertiesOf('port'), [{ type: 'integer', minimum: 1, maximum: 65535 }]);
    testMatch.same(propertiesOf('urls'), [
      { maxItems: 2 },
      { maxLength: 5, field: 'urls' },
      { format: 'uri' },
    ]);
    testMatch.same(propertiesOf('email'), [{ format: 'email' }, { writeOnly: true }]);
  });
});

describe('dynamic options', () => {
  const MaxLen = defineValidator<number>({
    fqn: 'pipeline-test.dynamic.MaxLen',
    message: 'At most {{max}}',
    check: (value, max) => (typeof value === 'string' && value.length > max ? { max } : undefined),
    validate: (max) => {
      if (!Number.isInteger(max) || max < 0) {
        throw new DeveloperError('pipeline-test.dynamic.invalid-max', { max });
      }
    },
    properties: { 'json-schema': (max) => ({ maxLength: max }) },
  });
  const Between = defineValidator<{ min: number; max: number }>({
    fqn: 'pipeline-test.dynamic.Between',
    message: 'Between {{min}} and {{max}}',
    check: (value, { min, max }) =>
      typeof value === 'number' && (value < min || value > max) ? { min, max } : undefined,
  });
  const Cut = definePipe<number>({
    fqn: 'pipeline-test.dynamic.Cut',
    mode: 'beforeValidate',
    transform: (value, length) => (typeof value === 'string' ? value.slice(0, length) : value),
  });

  test('[common-t910] a dynamic option is read when the rule runs, not when the class is defined', () => {
    let max = 3;
    class Title {
      @Field('leyyo.core.PlainText')
      @MaxLen(dynamic(() => max))
      title!: string;
    }
    assert.equal(parseInput<Title>({ title: 'abc' }, Title).title, 'abc');
    max = 2;
    const error = testTool.errorOf(() => parseInput({ title: 'abc' }, Title));
    assert.equal((error as ValidationError).items[0]?.params['max'], 2);
    const field = fieldsOf(Title)[0];
    const rule = field?.validators[0];
    const schemaOf = rule?.spec.properties?.['json-schema'] as
      ((options: unknown) => unknown) | undefined;
    testMatch.same(schemaOf?.(rule?.options), { maxLength: 2 });
  });

  test('[common-t911] inside an options object, and in pipes and scopes', () => {
    let max = 10;
    let cut = 2;
    class Range {
      @Field('leyyo.core.Integer')
      @Between({ min: 1, max: dynamic(() => max) })
      count!: number;
      @Field('leyyo.core.PlainText[]')
      @Cut.items(dynamic(() => cut))
      codes!: string[];
    }
    testMatch.same(parseInput({ count: 7, codes: ['abc', 'de'] }, Range), {
      count: 7,
      codes: ['ab', 'de'],
    });
    max = 5;
    cut = 1;
    assert.ok(
      testTool.errorOf(() => parseInput({ count: 7, codes: [] }, Range)) instanceof ValidationError,
    );
    testMatch.same(parseInput<Range>({ count: 5, codes: ['abc'] }, Range).codes, ['a']);
  });

  test('[common-t912] the options are checked with the value read; a fixed wrong value fails at once', () => {
    let max = -1;
    class Late {
      @Field('leyyo.core.PlainText')
      @MaxLen(dynamic(() => max))
      title!: string;
    }
    testMatch.like(
      testTool.errorOf(() => parseInput({ title: 'a' }, Late)),
      {
        code: 'pipeline-test.dynamic.invalid-max',
      },
    );
    max = 1;
    assert.equal(parseInput<Late>({ title: 'a' }, Late).title, 'a');
    assert.throws(() => MaxLen(-1), DeveloperError);
  });

  test('[common-t913] within a context the value is read once per field rule', () => {
    let reads = 0;
    class Counted {
      @Field('leyyo.core.PlainText[]')
      @MaxLen.items(
        dynamic(() => {
          reads++;
          return 5;
        }),
      )
      tags!: string[];
    }
    asl.$test({}, () => {
      parseInput({ tags: ['a', 'b', 'c'] }, Counted);
      parseInput({ tags: ['d'] }, Counted);
    });
    assert.equal(reads, 1);
    parseInput({ tags: ['a', 'b'] }, Counted);
    assert.equal(reads, 3);
  });

  test.skipIf(IS_DIST)(
    '[common-t914] options that refer to themselves end the walk instead of overflowing the stack',
    () => {
      const plain: Record<string, unknown> = { min: 1 };
      plain['self'] = plain;
      const list: unknown[] = [1];
      list.push(list);
      assert.equal(dynamicOptions.has(plain), false);
      assert.equal(dynamicOptions.has(list), false);
      assert.equal(dynamicOptions.read(plain, undefined), plain);

      const withDynamic: Record<string, unknown> = { max: dynamic(() => 7) };
      withDynamic['self'] = withDynamic;
      assert.equal(dynamicOptions.has(withDynamic), true);
      const resolved = dynamicOptions.read<Record<string, unknown>>(withDynamic, undefined);
      assert.equal(resolved['max'], 7);
      assert.equal(resolved['self'], withDynamic);
    },
  );
});

describe('rules outside a DTO and the root path', () => {
  const ShortText = defineValidator<number>({
    fqn: 'pipeline-test.outside.ShortText',
    message: 'At most {{max}}',
    check: (value, max) => (typeof value === 'string' && value.length > max ? { max } : undefined),
  });
  const Upper = definePipe({
    fqn: 'pipeline-test.outside.Upper',
    mode: 'beforeValidate',
    transform: (value) => (typeof value === 'string' ? value.toUpperCase() : value),
  });

  test('[common-t915] ruleOf tells what a rule decorator applies', () => {
    testMatch.like(ruleOf(ShortText(3)), { kind: 'validator', options: 3, scope: 'self' });
    testMatch.like(ruleOf(ShortText.items(2)), { kind: 'validator', scope: 'items' });
    testMatch.like(ruleOf(Upper()), { kind: 'pipe', scope: 'self' });
    assert.equal(ruleOf(Field('leyyo.core.PlainText')), undefined);
    assert.equal(ruleOf('x'), undefined);
  });

  test('[common-t916] checkRule answers the violations of a validator, at the given path', () => {
    testMatch.same(checkRule(ShortText(3), 'abc'), []);
    testMatch.same(checkRule(ShortText(3), undefined), []);
    const [violation] = checkRule(ShortText(3), 'abcd', { path: '$.name' });
    testMatch.like(violation?.params, {
      max: 3,
      path: '$.name',
      rule: 'pipeline-test.outside.ShortText',
    });
    assert.equal(violation?.message, 'At most 3');
    const scoped = checkRule(ShortText.items(1), ['a', 'bc', 'de'], { path: '$.tags' });
    testMatch.same(
      scoped.map((v) => v.params['path']),
      ['$.tags[1]', '$.tags[2]'],
    );
    let max = 1;
    assert.equal(checkRule(ShortText(dynamic(() => max)), 'ab').length, 1);
    max = 5;
    assert.equal(checkRule(ShortText(dynamic(() => max)), 'ab').length, 0);
    assert.throws(() => checkRule(Upper(), 'a'), DeveloperError);
  });

  test('[common-t917] a root path puts every issue and violation below it', () => {
    @Fqn('pipelinetest.outside.LineDto')
    class LineDto {
      @Field('leyyo.core.Integer')
      @Min1()
      qty!: number;
    }
    class OrderDto {
      @Field('pipelinetest.outside.LineDto[]')
      lines!: LineDto[];
    }
    const error = testTool.errorOf(() =>
      parseInput({ lines: [{ qty: 0 }, { qty: 'x' }] }, OrderDto, { path: '$.order' }),
    );
    testMatch.same((error as ValidationError).items.map((i) => i.params['path']).sort(), [
      '$.order.lines[0].qty',
      '$.order.lines[1].qty',
    ]);
    const castError = testTool.errorOf(() => cast('x', 'leyyo.core.Integer', { path: '$.limit' }));
    assert.equal((castError as TypeCheckError).items[0]?.params['path'], '$.limit');
    assert.throws(() => cast(1, 'leyyo.core.Integer', { path: 'limit' }), DeveloperError);
  });
});

const Min1 = defineValidator({
  fqn: 'pipeline-test.outside.Min1',
  message: 'At least 1',
  check: (value) => (typeof value === 'number' && value < 1 ? { min: 1 } : undefined),
});

describe('ranges open on one side', () => {
  test('[common-t918] Integer and PlainText say "at least" or "at most" when only one end is set', () => {
    class RiderDto {
      @Field('number')
      @Integer({ min: 18 })
      age!: number;
      @Field('number')
      @Integer({ max: 9 })
      gears!: number;
      @Field('number')
      @Integer({ min: 1, max: 9 })
      bags!: number;
      @Field('string')
      @PlainText({ min: 3 })
      nickname!: string;
    }
    const error = testTool.errorOf(() =>
      parseInput({ age: 12, gears: 11, bags: 10, nickname: 'ab' }, RiderDto),
    );
    assert.ok(error instanceof ValidationError);
    testMatch.same(
      error.items.map((i) => i.message),
      [
        'Must be an integer of at least 18',
        'Must be an integer of at most 9',
        'Must be an integer from 1 to 9',
        'Must be a text of at least 3 characters',
      ],
    );
    const translations: Readonly<Record<string, Readonly<Record<string, string>>>> = {
      tr: {
        'leyyo.core.Integer#at-least': 'En az {{min}} olmalı',
        'leyyo.core.Integer': '{{min}} ile {{max}} arasında olmalı',
      },
    };
    const texts: ErrorI18nSource = { text: (key, locale) => translations[locale]?.[key] };
    const [age, , bags] = error.items;
    assert.ok(age !== undefined && bags !== undefined);
    assert.equal(localizeError(age, 'tr', texts), 'En az 18 olmalı');
    assert.equal(localizeError(bags, 'tr', texts), '1 ile 9 arasında olmalı');
  });
});

describe('the shared response form', () => {
  @Fqn('test.shared.Row')
  @Dto()
  class SharedRow {
    @Field('number')
    id!: number;
    @Field('string[]')
    tags!: string[];
  }

  @Fqn('test.shared.Account')
  @Dto()
  class SharedAccount {
    @Field('string')
    name!: string;
    @Secret()
    @Field('string')
    password!: string;
    @Field('test.shared.Row')
    row!: SharedRow;
  }

  test.skipIf(IS_DIST)(
    '[common-t1793] transformShared shares what nothing changes, copies the rest and falls back to the copy on a circle',
    async () => {
      const { transformShared } = await import('../src/pipeline/output.ts');
      const rows = cast<SharedRow[]>(
        [
          { id: 1, tags: ['a'] },
          { id: 2, tags: [] },
        ],
        'test.shared.Row[]',
      );
      // Nothing to change: the very same list and rows.
      assert.equal(transformShared(rows), rows);
      const account = cast<SharedAccount>(
        { name: 'n', password: 'p', row: { id: 3, tags: ['b'] } },
        SharedAccount,
      );
      const list = [rows[0], account];
      const out = transformShared(list) as unknown[];
      // A changed item copies its list and itself, never the input; unchanged parts are shared.
      assert.notEqual(out, list);
      assert.equal(out[0], rows[0]);
      const sent = out[1] as Record<string, unknown>;
      assert.notEqual(sent, account);
      assert.ok(sent instanceof SharedAccount);
      testMatch.same(Object.keys(sent), ['name', 'row']);
      assert.equal(sent.row, account.row);
      assert.equal(account.password, 'p');
      testMatch.same(out, transform(list, 'response'));
      // A circle: the full copy of transform, which keeps it.
      const loop: Record<string, unknown> = { id: 1 };
      loop['self'] = loop;
      const copied = transformShared(loop) as Record<string, unknown>;
      assert.notEqual(copied, loop);
      assert.equal(copied['self'], copied);
    },
  );

  test.skipIf(IS_DIST)(
    '[common-t1800] transformShared walks a shared part once and copies a changed one once',
    async () => {
      const { transformShared } = await import('../src/pipeline/output.ts');
      // A chain of diamonds: each level holds the next one twice; walked again at each meeting it
      // would take 2^40 steps.
      let level: Record<string, unknown> = { id: 0 };
      for (let index = 1; index <= 40; index++) {
        level = { left: level, right: level };
      }
      const started = performance.now();
      assert.equal(transformShared(level), level);
      assert.ok(performance.now() - started < 1000);
      // A secret row met twice is copied once, so both places hold the same copy.
      const account = cast<SharedAccount>(
        { name: 'n', password: 'p', row: { id: 3, tags: [] } },
        SharedAccount,
      );
      const twice = transformShared([account, account]) as unknown[];
      assert.notEqual(twice[0], account);
      assert.equal(twice[0], twice[1]);
    },
  );
});

describe('transitions', () => {
  test('[common-t1795] @Transitions takes a value among its states and refuses a map with a target that is no state', () => {
    @Fqn('test.transitions.Order')
    @Dto()
    class TransitionOrder {
      @Transitions({ draft: ['sent'], sent: ['done', 'draft'], done: [] })
      @Field('string')
      status!: string;
    }
    assert.equal(parseInput<TransitionOrder>({ status: 'sent' }, TransitionOrder).status, 'sent');
    assert.throws(() => parseInput({ status: 'lost' }, TransitionOrder), ValidationError);
    const applied = (map: Record<string, string[]>) => (): unknown => {
      class Bad {
        @Transitions(map)
        @Field('string')
        status!: string;
      }
      return fieldsOf(Bad);
    };
    assert.throws(applied({ draft: ['gone'] }), (e: unknown) => {
      assert.ok(e instanceof DeveloperError);
      assert.match(e.message, /draft -> gone/);
      return true;
    });
    assert.throws(applied({}), DeveloperError);
  });
});

describe('the mode of a pipe where it is used (rule-227)', () => {
  const Shout = definePipe({
    fqn: 'pipeline-test.Shout',
    modes: ['beforeValidate', 'response'],
    transform: (value, _options, ctx) =>
      typeof value === 'string' ? `${value.toUpperCase()}@${ctx.mode}` : value,
  });
  const Zeros = definePipe<number>({
    fqn: 'pipeline-test.Zeros',
    modes: ['beforeValidate', 'response'],
    transform: (value, width) => (typeof value === 'string' ? value.padStart(width, '0') : value),
  });

  test('[common-t1948] a use runs in the default mode of its pipe, or in the one it picks', () => {
    class ModeDto {
      @Field('leyyo.core.PlainText')
      @Shout()
      given!: string;
      @Field('leyyo.core.PlainText')
      @Shout(undefined, { mode: 'response' })
      sent!: string;
      @Field('leyyo.core.PlainText')
      @Zeros(4, { mode: 'response' })
      code!: string;
    }
    const dto = parseInput<ModeDto>({ given: 'a', sent: 'b', code: '7' }, ModeDto);
    testMatch.same([dto.given, dto.sent, dto.code], ['A@beforeValidate', 'b', '7']);
    const out = transform(dto, 'response') as ModeDto;
    testMatch.same([out.given, out.sent, out.code], ['A@beforeValidate', 'B@response', '0007']);
    const use = ruleOf(Shout(undefined, { mode: 'response' }));
    assert.equal(use?.kind === 'pipe' ? use.mode : undefined, 'response');
    const plain = ruleOf(Shout());
    assert.equal(plain?.kind === 'pipe' ? plain.mode : undefined, 'beforeValidate');
  });

  test('[common-t1949] one field carries a pipe once per mode: a use in another mode is a rule of its own', () => {
    class BothDto {
      @Field('leyyo.core.PlainText')
      @Shout()
      @Shout(undefined, { mode: 'response' })
      name!: string;
    }
    const dto = parseInput<BothDto>({ name: 'a' }, BothDto);
    assert.equal(dto.name, 'A@beforeValidate');
    assert.equal((transform(dto, 'response') as BothDto).name, 'A@BEFOREVALIDATE@response');
  });

  test('[common-t1950] a mode outside the modes of the pipe, and modes that are empty or repeat, are developer errors', () => {
    assert.equal(
      testTool.codeOf(() => Shout(undefined, { mode: 'log' })),
      'leyyo.core.pipe.mode-not-allowed',
    );
    // A pipe of one mode allows only that one.
    assert.equal(
      testTool.codeOf(() => Trim(undefined, { mode: 'response' })),
      'leyyo.core.pipe.mode-not-allowed',
    );
    assert.equal(
      testTool.codeOf(() =>
        definePipe({
          fqn: 'pipeline-test.Twice',
          modes: ['response', 'response'],
          transform: (value) => value,
        }),
      ),
      'leyyo.core.pipe.invalid-modes',
    );
  });
});
