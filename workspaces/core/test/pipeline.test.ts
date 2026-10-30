import { describe, expect, it } from 'vitest';
import type { RuleViolationError } from '@leyyo/core';
import {
  assertType,
  cast,
  classNode,
  classOfNode,
  DeveloperError,
  definePipe,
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

const errorOf = (fn: () => unknown): unknown => {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return undefined;
};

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
    const error = errorOf(() => cast({ name: 5, age: 'x', address: {}, tags: [] }, UserDto));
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
    const error = errorOf(() => cast({ id: 1, extra: 2 }, Strict)) as TypeCheckError;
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
    expect((errorOf(() => cast({ id: 1 }, WithArgs)) as DeveloperError).code).toBe(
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
    const error = errorOf(() =>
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
    const error = errorOf(() => parseInput({ value: 'x' }, Target)) as DeveloperError;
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
    const bad = errorOf(() => MaxLength(-1)) as DeveloperError;
    expect(bad).toBeInstanceOf(DeveloperError);
    expect(bad.code).toBe('pipeline-test.max-length.invalid');
    expect((errorOf(() => Pad(0)) as DeveloperError).code).toBe('pipeline-test.pad.invalid');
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
