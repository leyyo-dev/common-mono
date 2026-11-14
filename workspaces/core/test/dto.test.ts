import { describe, expect, it } from 'vitest';
import type { HandlerContext } from '@leyyo/core';
import {
  cast,
  compileHandler,
  Dto,
  generic,
  Container,
  defineEndpoint,
  defineGroup,
  defineHost,
  defineValidator,
  defineView,
  Exclude,
  Expose,
  Field,
  findByFqn,
  Groups,
  IntersectionType,
  isDto,
  OmitType,
  Output,
  parseInput,
  PartialType,
  PickType,
  Pii,
  redact,
  ruleSets,
  transform,
  ValidateIf,
  ValidationError,
  VIEW,
  Input,
  PipelineSettings,
} from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

const UserView = defineView(true, 'dto.test.UserView', 'public', 'self', 'admin');
const ReportView = defineView('dto.test.ReportView', 'summary', 'full');
// The only group set of this file, so it is also the default one.
const Step = defineGroup('dto.test.Step', 'create', 'update');

const Required = defineValidator({
  fqn: 'dto.test.Required',
  message: 'Required',
  runOnEmpty: true,
  check: (value) => (value === undefined || value === null || value === '' ? {} : undefined),
});
const MinLength = defineValidator<number>({
  fqn: 'dto.test.MinLength',
  message: 'Too short',
  check: (value, min) => (String(value).length >= min ? undefined : { min }),
});

class UserDto {
  @Field('text') name!: string;
  @Field('text') @Expose(UserView, 'admin', 'self') phone!: string;
  @Field('text') @Expose(true, 'admin') note!: string;
  @Field('text') @Expose('dto.test.ReportView', 'full') stats!: string;
  @Field('text') @Exclude() passwordHash!: string;
}

const user = cast<UserDto>(
  { name: 'Ann', phone: '555', note: 'n', stats: 's', passwordHash: 'h' },
  UserDto,
);

describe('[12.1] rule sets', () => {
  it('[12.1.1] a set and its keys have FQNs', () => {
    expect(UserView.fqn).toBe('dto.test.UserView');
    expect(findByFqn('dto.test.UserView')).toBe(UserView);
    expect(UserView.keyFqn('admin')).toBe('dto.test.UserView.admin');
    expect(UserView.has('admin')).toBe(true);
    expect(UserView.isDefault).toBe(true);
    expect(ReportView.isDefault).toBe(false);
  });

  it('[12.1.2] refuses a second default, a duplicate, empty or dotted keys', () => {
    expect(testTool.codeOf(() => defineView(true, 'dto.test.Other', 'a'))).toBe(
      'leyyo.core.rule-set.second-default',
    );
    expect(testTool.codeOf(() => defineView('dto.test.UserView', 'a'))).toBe(
      'leyyo.core.rule-set.duplicate',
    );
    expect(testTool.codeOf(() => defineView('dto.test.Empty'))).toBe('leyyo.core.rule-set.invalid');
    expect(testTool.codeOf(() => defineView('dto.test.Dotted', 'a.b'))).toBe(
      'leyyo.core.rule-set.invalid',
    );
  });

  it('[12.1.3] resolves a set by itself, its FQN, the default or none', () => {
    expect(ruleSets.resolve('view', ReportView, 'x')).toBe(ReportView);
    expect(ruleSets.resolve('view', 'dto.test.ReportView', 'x')).toBe(ReportView);
    expect(ruleSets.resolve('view', true, 'x')).toBe(UserView);
    expect(ruleSets.resolve('group', true, 'x')).toBe(Step);
    expect(ruleSets.resolve('view', false, 'x')).toBeUndefined();
    expect(testTool.codeOf(() => ruleSets.resolve('view', 'dto.test.Missing', 'x'))).toBe(
      'leyyo.core.rule-set.unknown',
    );
    expect(testTool.codeOf(() => ruleSets.resolve('group', UserView, 'x'))).toBe(
      'leyyo.core.rule-set.wrong-kind',
    );
  });
});

describe('[12.2] views', () => {
  it('[12.2.1] sends @Expose fields only in their views and never @Exclude ones', () => {
    const asPublic = transform(user, 'response', { view: 'public', viewSet: UserView });
    expect(asPublic).toEqual(
      Object.assign(Object.create(UserDto.prototype) as object, { name: 'Ann' }),
    );
    const asAdmin = transform(user, 'response', { view: 'admin', viewSet: UserView }) as UserDto;
    expect(Object.keys(asAdmin)).toEqual(['name', 'phone', 'note']);
    const asReport = transform(user, 'response', { view: 'full', viewSet: ReportView }) as UserDto;
    expect(Object.keys(asReport)).toEqual(['name', 'stats']);
    // Logs ignore views but never show excluded fields.
    expect(Object.keys(redact(user) as UserDto)).toEqual(['name', 'phone', 'note', 'stats']);
  });

  it('[12.2.2] rejects keys outside their set and notes unchecked ones', () => {
    class BadView {
      @Field('text') @Expose(UserView, 'root' as 'admin') secret!: string;
    }
    expect(testTool.codeOf(() => cast({ secret: 'x' }, BadView))).toBe(
      'leyyo.core.rule-set.unknown-key',
    );
    class Unbound {
      @Field('text') @Expose(false, 'beta') flag!: string;
    }
    expect(
      Object.keys(transform(cast({ flag: 'x' }, Unbound), 'response', { view: 'beta' }) as object),
    ).toEqual(['flag']);
    expect(ruleSets.unboundUses).toContain('Unbound.flag');
  });

  it('[12.2.3] handlers send their default view or the one a middleware picked', async () => {
    const hostDef = defineHost({ fqn: 'dto.test.Api', context: 'http' });
    const Api = hostDef.factory(() => hostDef.decorate());
    const getDef = defineEndpoint({ fqn: 'dto.test.Get', context: 'http' });
    const Get = getDef.factory(() => getDef.decorate());
    @Api()
    class UserApi {
      @Get() @Output(UserDto, { view: 'public' }) read(): UserDto {
        return user;
      }
      @Get() @Output(UserDto, { view: 'publik' }) typo(): UserDto {
        return user;
      }
    }
    const plan = compileHandler(UserApi, 'read', {
      container: new Container({ classes: [UserApi] }),
      pipeline: new PipelineSettings(),
    });
    expect((await plan.invoke(undefined)).ok && (await plan.invoke(undefined))).toMatchObject({
      body: { name: 'Ann' },
    });
    const asAdmin = await plan.invoke(undefined, (ctx: HandlerContext) => {
      ctx.set(VIEW, 'admin');
    });
    expect(asAdmin).toMatchObject({ body: { name: 'Ann', phone: '555', note: 'n' } });
    expect(testTool.codeOf(() => compileHandler(UserApi, 'typo'))).toBe(
      'leyyo.core.rule-set.unknown-key',
    );
  });
});

describe('[12.3] groups and conditions', () => {
  class CompanyDto {
    @Field('text') kind!: string;
    @Field('text | undefined') @Groups(Step, 'create') @Required() taxNo: string | undefined;
    @Field('text | undefined')
    @ValidateIf((input) => input['kind'] === 'company')
    @Required()
    title: string | undefined;
  }

  it('[12.3.1] runs grouped validators only in their groups', () => {
    expect(() => parseInput({ kind: 'person' }, CompanyDto, { groups: ['update'] })).not.toThrow();
    expect(() => parseInput({ kind: 'person' }, CompanyDto)).not.toThrow();
    const error = (() => {
      try {
        parseInput({ kind: 'person' }, CompanyDto, { groups: ['create'] });
      } catch (e) {
        return e as ValidationError;
      }
      return undefined;
    })();
    expect(error?.items.map((i) => i.params['path'])).toEqual(['$.taxNo']);
  });

  it('[12.3.2] runs conditional validators only when the condition holds', () => {
    expect(() => parseInput({ kind: 'person' }, CompanyDto)).not.toThrow();
    expect(() => parseInput({ kind: 'company' }, CompanyDto)).toThrow(ValidationError);
    expect(() => parseInput({ kind: 'company', title: 'Acme' }, CompanyDto)).not.toThrow();
  });

  it('[12.3.3] @Input checks its groups against the set', () => {
    const hostDef = defineHost({ fqn: 'dto.test.GroupApi', context: 'http' });
    const Api = hostDef.factory(() => hostDef.decorate());
    const postDef = defineEndpoint({ fqn: 'dto.test.Post', context: 'http' });
    const Post = postDef.factory(() => postDef.decorate());
    @Api()
    class CompanyApi {
      @Post() @Input(CompanyDto, { groups: ['craete'] }) create(): void {
        // never called
      }
    }
    expect(testTool.codeOf(() => compileHandler(CompanyApi, 'create'))).toBe(
      'leyyo.core.rule-set.unknown-key',
    );
  });
});

describe('[12.4] mapped types', () => {
  class CreateUserDto {
    @Field('text') @Required() @MinLength(3) name!: string;
    @Field('text') @Pii() email!: string;
    @Field('integer') age = 18;
  }

  it('[12.4.1] PartialType makes every field optional and keeps the other rules', () => {
    class UpdateUserDto extends PartialType(CreateUserDto) {
      @Field('boolean | undefined') isActive: boolean | undefined;
    }
    expect(isDto(UpdateUserDto)).toBe(true);
    const update = parseInput<UpdateUserDto>({ email: 'a@b.c' }, UpdateUserDto);
    expect(update).toBeInstanceOf(UpdateUserDto);
    // No default: a missing field stays missing.
    expect(update.age).toBeUndefined();
    expect(() => parseInput({ name: 'ab' }, UpdateUserDto)).toThrow(ValidationError);
    expect((redact(update) as UpdateUserDto).email).toBe('***');
  });

  it('[12.4.2] PickType and OmitType keep rules and defaults of the chosen fields', () => {
    class NameDto extends PickType(CreateUserDto, ['name', 'age']) {}
    class PublicDto extends OmitType(CreateUserDto, ['email']) {}
    expect(Object.keys(cast<NameDto>({ name: 'Ann' }, NameDto))).toEqual(['age', 'name']);
    expect(cast<PublicDto>({ name: 'Ann' }, PublicDto).age).toBe(18);
    expect(() => parseInput({ name: 'A' }, NameDto)).toThrow(ValidationError);
    expect(testTool.codeOf(() => PickType(CreateUserDto, ['nope' as 'name']))).toBe(
      'leyyo.core.dto.unknown-field',
    );
  });

  it('[12.4.3] IntersectionType joins two DTOs and refuses shared fields', () => {
    class AddressDto {
      @Field('text') city!: string;
    }
    class SignupDto extends IntersectionType(CreateUserDto, AddressDto) {}
    const signup = cast<SignupDto>({ name: 'Ann', email: 'a@b.c', city: 'Rome' }, SignupDto);
    expect(signup.city).toBe('Rome');
    expect(signup.age).toBe(18);
    expect(testTool.codeOf(() => IntersectionType(CreateUserDto, CreateUserDto))).toBe(
      'leyyo.core.dto.field-conflict',
    );
  });
});

class ItemDto {
  @Field('text') @MinLength(2) name!: string;
}

@Dto({ params: ['T'] })
class PageDto<T> {
  @Field('T[]') items!: T[];
  @Field('integer') total = 0;
}

describe('[12.5] generic DTOs', () => {
  it('[12.5.1] a use gives the type argument; its fields are cast and validated with it', () => {
    const page = parseInput<PageDto<ItemDto>>(
      { items: [{ name: 'ab' }], total: '1' },
      generic(PageDto, ItemDto),
    );
    expect(page).toBeInstanceOf(PageDto);
    expect(page.items[0]).toBeInstanceOf(ItemDto);
    expect(page.total).toBe(1);
    let error: unknown;
    try {
      parseInput({ items: [{ name: 'a' }] }, generic(PageDto, ItemDto));
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).items[0]?.params).toMatchObject({
      path: '$.items[0].name',
      rule: 'dto.test.MinLength',
    });
  });

  it('[12.5.2] arguments nest; a generic DTO needs them all, and only named types take them', () => {
    const nested = cast<PageDto<PageDto<ItemDto>>>(
      { items: [{ items: [{ name: 'xy' }] }] },
      generic(PageDto, generic(PageDto, ItemDto)),
    );
    expect(nested.items[0]?.items[0]).toBeInstanceOf(ItemDto);
    expect(testTool.codeOf(() => cast({ items: [] }, PageDto))).toBe('leyyo.core.type.arity');
    expect(testTool.codeOf(() => generic('string[]', ItemDto))).toBe('leyyo.core.type.not-generic');
  });

  it('[12.5.3] a subclass fixes the parameter with bind and is used without arguments', () => {
    @Dto({ bind: { T: ItemDto } })
    class ItemPage extends PageDto<ItemDto> {}
    const page = cast<ItemPage>({ items: [{ name: 'cd' }] }, ItemPage);
    expect(page.items[0]).toBeInstanceOf(ItemDto);
  });

  it('[12.5.4] a mapped type keeps the open parameters of its base', () => {
    const PartialPage = PartialType(PageDto);
    const page = cast<{ items?: ItemDto[] }>(
      { items: [{ name: 'ef' }] },
      generic(PartialPage, ItemDto),
    );
    expect(page.items?.[0]).toBeInstanceOf(ItemDto);
  });

  it('[12.5.5] type parameters are unique PascalCase names', () => {
    expect(testTool.codeOf(() => Dto({ params: ['t'] }))).toBe('leyyo.core.dto.invalid-param');
    expect(testTool.codeOf(() => Dto({ params: ['T', 'T'] }))).toBe('leyyo.core.dto.invalid-param');
  });
});

describe('[12.6] fields without a type', () => {
  it('[12.6.1] @Field() fails until leyyo fill writes the type', () => {
    expect(testTool.codeOf(() => Field())).toBe('leyyo.core.dto.no-type');
  });
});
