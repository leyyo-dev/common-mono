import { describe, expect, it } from 'vitest';
import type { RuleViolationError } from '@leyyo/core';
import {
  assertType,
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
  redact,
  transform,
  TypeCheckError,
  TypeMismatchError,
  ValidationError,
} from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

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
  @Field('text') @MinLength(2) city!: string;
}

@Fqn('pipeline-test.UserDto')
class UserDto {
  @Field('text') @Trim() @MinLength(3) @Upper() name!: string;
  @Field('integer') age = 18;
  @Field(AddressDto) address!: AddressDto;
  @Field('List<text>') tags!: List<string>;
  @Field('text | undefined') @Required() nickname: string | undefined;
}

describe('[9.1] DTO cast', () => {
  it('[9.1.1] builds instances from plain objects, nested DTOs and collections', () => {
    const user = cast<UserDto>(
      { name: 'Ann', address: { city: 'Rome' }, tags: 'a', nickname: 'an' },
      UserDto,
    );
    expect(user).toBeInstanceOf(UserDto);
    expect(user.address).toBeInstanceOf(AddressDto);
    expect(user.tags).toBeInstanceOf(List);
    expect(user.tags).toEqual(['a']);
    // A missing field takes the field initializer as its default.
    expect(user.age).toBe(18);
    expect(isType(user, UserDto)).toBe(true);
    expect(isType({ name: 'Ann' }, UserDto)).toBe(false);
    expect(cast('pipeline-test.UserDto', 'string')).toBe('pipeline-test.UserDto');
  });

  it('[9.1.2] reports every wrong field with its path', () => {
    const error = testTool.errorOf(() =>
      cast({ name: 5, age: 'x', address: {}, tags: [] }, UserDto),
    );
    expect(error).toBeInstanceOf(TypeCheckError);
    expect((error as TypeCheckError).items.map((item) => item.path)).toEqual([
      '$.age',
      '$.address.city',
    ]);
  });

  it('[9.1.3] strips unknown fields, or rejects them with @Dto({ extra: "reject" })', () => {
    class Loose {
      @Field('integer') id!: number;
    }
    @Dto({ extra: 'reject' })
    class Strict {
      @Field('integer') id!: number;
    }
    expect(cast({ id: 1, extra: 2 }, Loose)).toEqual(Object.assign(new Loose(), { id: 1 }));
    const error = testTool.errorOf(() => cast({ id: 1, extra: 2 }, Strict)) as TypeCheckError;
    expect(error.items[0]?.params).toMatchObject({ path: '$.extra', reason: 'unknown field' });
  });

  it('[9.1.4] subclasses inherit fields; lazy references resolve later', () => {
    class Base {
      @Field('integer') id!: number;
    }
    class Child extends Base {
      @Field(lazyRef(() => Leaf)) leaf!: Leaf;
    }
    class Leaf {
      @Field('boolean') isOn!: boolean;
    }
    const child = cast<Child>({ id: '1', leaf: { isOn: 'yes' } }, Child);
    expect(child.id).toBe(1);
    expect(child.leaf.isOn).toBe(true);
    expect(() => {
      assertType(child, Child);
    }).not.toThrow();
  });

  it('[9.1.5] rejects a DTO whose constructor takes parameters, and a private field', () => {
    class WithArgs {
      @Field('integer') id!: number;
      constructor(readonly seed: number) {}
    }
    expect((testTool.errorOf(() => cast({ id: 1 }, WithArgs)) as DeveloperError).code).toBe(
      'leyyo.core.dto.constructor-params',
    );
    expect(() => {
      class Hidden {
        @Field('integer') #id = 0;
        get id(): number {
          return this.#id;
        }
      }
      return Hidden;
    }).toThrow('@Field must be on a public instance field: #id');
  });
});

describe('[9.2] input pipeline', () => {
  it('[9.2.1] runs pipes and validators around the cast, in the written order', () => {
    const user = parseInput<UserDto>(
      { name: '  ann ', address: { city: 'Rome' }, tags: [], nickname: 'a' },
      UserDto,
    );
    expect(user.name).toBe('ANN');
  });

  it('[9.2.2] collects type problems and rule violations into one error', () => {
    const error = testTool.errorOf(() =>
      parseInput({ name: ' ab ', age: 'x', address: { city: 'R' }, tags: [] }, UserDto),
    );
    expect(error).toBeInstanceOf(ValidationError);
    const items = (error as ValidationError).items;
    expect(items.map((item) => [item.constructor.name, item.params['path']])).toEqual([
      ['TypeMismatchError', '$.age'],
      ['RuleViolationError', '$.name'],
      ['RuleViolationError', '$.address.city'],
      ['RuleViolationError', '$.nickname'],
    ]);
    const violation = items[1] as RuleViolationError;
    expect(violation.params['rule']).toBe('pipeline-test.MinLength');
    expect(violation.params['$code']).toBeUndefined();
    expect(violation.message).toBe('Must be at least 3 characters');
    expect(violation.path).toBe('$.name');
    expect(items[0]).toBeInstanceOf(TypeMismatchError);
    expect((error as ValidationError).params['$status']).toBe(422);
  });

  it('[9.2.3] a pipe that throws is a developer error', () => {
    const Broken = definePipe({
      fqn: 'pipeline-test.Broken',
      mode: 'beforeValidate',
      transform: () => {
        throw new Error('bug');
      },
    });
    class Target {
      @Field('text') @Broken() value!: string;
    }
    const error = testTool.errorOf(() => parseInput({ value: 'x' }, Target)) as DeveloperError;
    expect(error).toBeInstanceOf(DeveloperError);
    expect(error.code).toBe('leyyo.core.pipe.failed');
  });
});

class ContactDto {
  @Field('pipelinetest.Email') @Pii() email!: string;
  @Field('List<pipelinetest.Email>') @Pii() others!: List<string>;
  @Field('text') @Pii({ mask: 'partial' }) phone!: string;
  @Field('text') @Pii() secret!: string;
  @Field('text') @Pii({ mask: 'remove' }) token!: string;
  @Field('pipelinetest.Email') plain!: string;
  @Field('text') @Hide() note!: string;
}

describe('[9.3] PII and output modes', () => {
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

  it('[9.3.1] masks @Pii fields by their type, by an explicit mask, or removes them', () => {
    const logged = redact(contact) as Record<string, unknown>;
    expect(logged).toBeInstanceOf(ContactDto);
    expect(logged['email']).toBe('j***@x.com');
    expect(logged['others']).toEqual(['b***@y.com']);
    expect(logged['others']).toBeInstanceOf(List);
    expect(logged['phone']).toBe('*********4567');
    expect(logged['secret']).toBe('***');
    expect(Object.hasOwn(logged, 'token')).toBe(false);
    // Without @Pii a value stays, even when its type has a mask.
    expect(logged['plain']).toBe('joe@z.com');
    // The input is not changed.
    expect(contact.email).toBe('jane@x.com');
  });

  it('[9.3.2] runs only the pipes of the requested mode, through nested values', () => {
    const wrapped = { contacts: [contact], when: new Date(0) };
    const sent = transform(wrapped, 'response') as { contacts: ContactDto[]; when: Date };
    expect(sent.contacts[0]?.note).toBe('[hidden]');
    expect(sent.contacts[0]?.email).toBe('jane@x.com');
    expect(sent.when).toBe(wrapped.when);
  });

  it('[9.3.3] copies circular references once', () => {
    const node: Record<string, unknown> = { name: 'a' };
    node['self'] = node;
    const copied = redact(node) as Record<string, unknown>;
    expect(copied).not.toBe(node);
    expect(copied['self']).toBe(copied);
  });
});

describe('[9.4] masks of collections, unions and records', () => {
  it('[9.4.1] masks items of collections and records by the item type', () => {
    class Book {
      @Field('pipelinetest.Email | undefined') @Pii() owner: string | undefined;
      @Field('pipelinetest.Email[]') @Pii() readers!: string[];
      @Field('Record<text, pipelinetest.Email>') @Pii() byRole!: Record<string, string>;
      @Field('Set<text>') @Pii() codes!: Set<string>;
      @Field('Map<text, text>') @Pii({ mask: 'partial' }) pins!: Map<string, string>;
      @Field('text') @Pii({ mask: 'partial' }) short!: string;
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
    expect(logged.owner).toBe('a***@a.com');
    expect(logged.readers).toEqual(['b***@b.com']);
    expect(logged.byRole).toEqual({ admin: 'c***@c.com' });
    expect(logged.codes).toEqual(new Set(['***']));
    expect(logged.pins).toEqual(new Map([['a', '**3456']]));
    expect(logged.short).toBe('***');
  });

  it('[9.4.2] copies sets and maps that hold DTOs', () => {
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
    expect([...logged.set][0]?.email).toBe('x***@y.com');
    expect(logged.map.get('c')?.email).toBe('x***@y.com');
  });
});

describe('[9.5] rule definitions', () => {
  it('[9.5.1] validate checks the options where a validator or a pipe is used', () => {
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
    expect(bad).toBeInstanceOf(DeveloperError);
    expect(bad.code).toBe('pipeline-test.max-length.invalid');
    expect((testTool.errorOf(() => Pad(0)) as DeveloperError).code).toBe(
      'pipeline-test.pad.invalid',
    );
    class Target {
      @Field('text') @MaxLength(5) @Pad(3) name!: string;
    }
    expect(parseInput<Target>({ name: 'a' }, Target).name).toBe('a..');
  });

  it('[9.5.2] classOfNode gives the class a type node names', () => {
    expect(classOfNode(classNode(AddressDto))).toBe(AddressDto);
    expect(classOfNode({ kind: 'ref', name: 'pipeline-test.Unknown', args: [] })).toBeUndefined();
  });
});

describe('[9.6] rule scopes', () => {
  it('[9.6.1] a validator checks every item, key or value, with its path', () => {
    class Target {
      @Field('text[]') @MinLength.items(2) tags!: string[];
      @Field('Set<text>') @MinLength.items(2) codes!: Set<string>;
      @Field('Map<text, text>') @MinLength.keys(2) @MinLength.values(3) labels!: Map<
        string,
        string
      >;
      @Field('Record<text, text>') @MinLength.values(3) notes!: Record<string, string>;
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
    expect(error).toBeInstanceOf(ValidationError);
    const paths = (error.items as RuleViolationError[]).map((e) => e.path);
    expect(paths).toEqual([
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
    expect(ok.labels.get('aa')).toBe('abc');
  });

  it('[9.6.2] a scope and the value itself are separate rules on one field', () => {
    class Target {
      @Field('text[]') @MinLength(2) @MinLength.items(3) tags!: string[];
    }
    expect(parseInput<Target>({ tags: ['abc', 'def'] }, Target).tags).toEqual(['abc', 'def']);
    const error = testTool.errorOf(() =>
      parseInput({ tags: ['abc', 'de'] }, Target),
    ) as ValidationError;
    expect((error.items as RuleViolationError[]).map((e) => e.path)).toEqual(['$.tags[1]']);
    const validators = fieldsOf(Target)[0]?.validators ?? [];
    expect(validators.map((v) => [v.scope, v.options])).toEqual([
      ['self', 2],
      ['items', 3],
    ]);
  });

  it('[9.6.3] a pipe changes every item and keeps the kind of the collection', () => {
    class Target {
      @Field('List<text>') @Trim.items() @Upper.items() tags!: List<string>;
      @Field('Set<text> | undefined') @Upper.items() codes: Set<string> | undefined;
      @Field('Record<text, text>') @Upper.keys() @Hide.values() notes!: Record<string, string>;
    }
    const value = parseInput<Target>({ tags: [' a ', 'b'], notes: { x: 'secret' } }, Target);
    expect(value.tags).toBeInstanceOf(List);
    expect([...value.tags]).toEqual(['A', 'B']);
    expect(value.codes).toBeUndefined();
    expect(Object.keys(value.notes)).toEqual(['X']);
    expect(parseInput<Target>({ tags: [], codes: ['q'], notes: {} }, Target).codes).toEqual(
      new Set(['Q']),
    );
    expect(transform(value, 'response')).toMatchObject({ notes: { X: '[hidden]' } });
  });

  it('[9.6.4] REMOVE leaves the item out; @Pii.items masks each item', () => {
    const DropEmpty = definePipe({
      fqn: 'pipeline-test.DropEmpty',
      mode: 'response',
      transform: (value) => (value === '' ? REMOVE : value),
    });
    class Target {
      @Field('string[]') @DropEmpty.items() tags!: string[];
      @Field('string[]') @Pii.items({ mask: 'partial' }) phones!: string[];
    }
    const value = parseInput<Target>({ tags: ['a', '', 'b'], phones: ['5551234567'] }, Target);
    expect(transform(value, 'response')).toMatchObject({ tags: ['a', 'b'] });
    expect(redact(value)).toMatchObject({ phones: ['******4567'] });
  });

  it('[9.6.5] a scope the field has not, or the rule does not allow, fails as the class is defined', () => {
    class Target {
      @Field('text') @MinLength.items(2) name!: string;
    }
    const mismatch = testTool.errorOf(() => fieldsOf(Target)) as DeveloperError;
    expect(mismatch.code).toBe('leyyo.core.rule.scope-mismatch');
    expect(mismatch.params).toMatchObject({ scope: 'items', type: 'text' });
    class Keyed {
      @Field('text[]') @MinLength.keys(2) tags!: string[];
    }
    expect((testTool.errorOf(() => fieldsOf(Keyed)) as DeveloperError).code).toBe(
      'leyyo.core.rule.scope-mismatch',
    );
    expect((testTool.errorOf(() => Secret.items()) as DeveloperError).code).toBe(
      'leyyo.core.rule.scope-not-allowed',
    );
  });

  it('[9.6.6] scopeNodeOf gives the type a scope sees', () => {
    expect(scopeNodeOf(toNode('text[] | undefined'), 'items')).toEqual(toNode('text'));
    expect(scopeNodeOf(toNode('Map<integer, date>'), 'keys')).toEqual(toNode('integer'));
    expect(scopeNodeOf(toNode('Record<text, date>'), 'values')).toEqual(toNode('date'));
    expect(scopeNodeOf(toNode('text | integer'), 'items')).toBeUndefined();
    expect(scopeNodeOf(toNode('text'), 'self')).toEqual(toNode('text'));
  });
});

describe('[9.7] named properties', () => {
  it('[9.7.1] built-in and choice types give their JSON Schema', () => {
    const schemaOf = (name: string): unknown =>
      resolveType(name).properties?.['json-schema']?.([], { direction: 'input' });
    expect(schemaOf('date')).toEqual({ type: 'string', format: 'date-time' });
    expect(schemaOf('text')).toEqual({ type: 'string', minLength: 1 });
    expect(schemaOf('Set')).toEqual({ type: 'array', uniqueItems: true });
    expect(schemaOf('Record')).toEqual({ type: 'object' });
    expect(schemaOf('symbol')).toBeUndefined();
    defineType({
      name: 'pipeline-test.Plain',
      apply: (value) => value,
    });
    expect(schemaOf('pipeline-test.Plain')).toBeUndefined();
  });

  it('[9.7.2] validators and pipes give theirs with the field, the scope and the type they see', () => {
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
      @Field('integer') @Port() port!: number;
      @Field('text[]') @MaxItems(2) @MaxItems.items(5) @Url.items() urls!: string[];
      @Field('text') @Email() @Secret() email!: string;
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
    expect(propertiesOf('port')).toEqual([{ minimum: 1, maximum: 65535 }]);
    expect(propertiesOf('urls')).toEqual([
      { maxItems: 2 },
      { maxLength: 5, field: 'urls' },
      { format: 'uri' },
    ]);
    expect(propertiesOf('email')).toEqual([{ format: 'email' }, { writeOnly: true }]);
  });
});

describe('[9.8] dynamic options', () => {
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

  it('[9.8.1] a dynamic option is read when the rule runs, not when the class is defined', () => {
    let max = 3;
    class Title {
      @Field('text') @MaxLen(dynamic(() => max)) title!: string;
    }
    expect(parseInput<Title>({ title: 'abc' }, Title).title).toBe('abc');
    max = 2;
    const error = testTool.errorOf(() => parseInput({ title: 'abc' }, Title));
    expect((error as ValidationError).items[0]?.params['max']).toBe(2);
    const field = fieldsOf(Title)[0];
    const rule = field?.validators[0];
    const schemaOf = rule?.spec.properties?.['json-schema'] as
      ((options: unknown) => unknown) | undefined;
    expect(schemaOf?.(rule?.options)).toEqual({ maxLength: 2 });
  });

  it('[9.8.2] inside an options object, and in pipes and scopes', () => {
    let max = 10;
    let cut = 2;
    class Range {
      @Field('integer') @Between({ min: 1, max: dynamic(() => max) }) count!: number;
      @Field('text[]') @Cut.items(dynamic(() => cut)) codes!: string[];
    }
    expect(parseInput({ count: 7, codes: ['abc', 'de'] }, Range)).toEqual({
      count: 7,
      codes: ['ab', 'de'],
    });
    max = 5;
    cut = 1;
    expect(testTool.errorOf(() => parseInput({ count: 7, codes: [] }, Range))).toBeInstanceOf(
      ValidationError,
    );
    expect(parseInput<Range>({ count: 5, codes: ['abc'] }, Range).codes).toEqual(['a']);
  });

  it('[9.8.3] the options are checked with the value read; a fixed wrong value fails at once', () => {
    let max = -1;
    class Late {
      @Field('text') @MaxLen(dynamic(() => max)) title!: string;
    }
    expect(testTool.errorOf(() => parseInput({ title: 'a' }, Late))).toMatchObject({
      code: 'pipeline-test.dynamic.invalid-max',
    });
    max = 1;
    expect(parseInput<Late>({ title: 'a' }, Late).title).toBe('a');
    expect(() => MaxLen(-1)).toThrow(DeveloperError);
  });

  it('[9.8.4] within a context the value is read once per field rule', () => {
    let reads = 0;
    class Counted {
      @Field('text[]')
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
    expect(reads).toBe(1);
    parseInput({ tags: ['a', 'b'] }, Counted);
    expect(reads).toBe(3);
  });
});

describe('[9.9] rules outside a DTO and the root path', () => {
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

  it('[9.9.1] ruleOf tells what a rule decorator applies', () => {
    expect(ruleOf(ShortText(3))).toMatchObject({ kind: 'validator', options: 3, scope: 'self' });
    expect(ruleOf(ShortText.items(2))).toMatchObject({ kind: 'validator', scope: 'items' });
    expect(ruleOf(Upper())).toMatchObject({ kind: 'pipe', scope: 'self' });
    expect(ruleOf(Field('text'))).toBeUndefined();
    expect(ruleOf('x')).toBeUndefined();
  });

  it('[9.9.2] checkRule answers the violations of a validator, at the given path', () => {
    expect(checkRule(ShortText(3), 'abc')).toEqual([]);
    expect(checkRule(ShortText(3), undefined)).toEqual([]);
    const [violation] = checkRule(ShortText(3), 'abcd', { path: '$.name' });
    expect(violation?.params).toMatchObject({
      max: 3,
      path: '$.name',
      rule: 'pipeline-test.outside.ShortText',
    });
    expect(violation?.message).toBe('At most 3');
    const scoped = checkRule(ShortText.items(1), ['a', 'bc', 'de'], { path: '$.tags' });
    expect(scoped.map((v) => v.params['path'])).toEqual(['$.tags[1]', '$.tags[2]']);
    let max = 1;
    expect(checkRule(ShortText(dynamic(() => max)), 'ab')).toHaveLength(1);
    max = 5;
    expect(checkRule(ShortText(dynamic(() => max)), 'ab')).toHaveLength(0);
    expect(() => checkRule(Upper(), 'a')).toThrow(DeveloperError);
  });

  it('[9.9.3] a root path puts every issue and violation below it', () => {
    @Fqn('pipelinetest.outside.LineDto')
    class LineDto {
      @Field('integer') @Min1() qty!: number;
    }
    class OrderDto {
      @Field('pipelinetest.outside.LineDto[]') lines!: LineDto[];
    }
    const error = testTool.errorOf(() =>
      parseInput({ lines: [{ qty: 0 }, { qty: 'x' }] }, OrderDto, { path: '$.order' }),
    );
    expect((error as ValidationError).items.map((i) => i.params['path']).sort()).toEqual([
      '$.order.lines[0].qty',
      '$.order.lines[1].qty',
    ]);
    const castError = testTool.errorOf(() => cast('x', 'integer', { path: '$.limit' }));
    expect((castError as TypeCheckError).items[0]?.params['path']).toBe('$.limit');
    expect(() => cast(1, 'integer', { path: 'limit' })).toThrow(DeveloperError);
  });
});

const Min1 = defineValidator({
  fqn: 'pipeline-test.outside.Min1',
  message: 'At least 1',
  check: (value) => (typeof value === 'number' && value < 1 ? { min: 1 } : undefined),
});
