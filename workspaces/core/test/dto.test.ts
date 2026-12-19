import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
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
  definePipe,
  defineValidator,
  defineView,
  DeveloperError,
  Exclude,
  Expose,
  Field,
  findByFqn,
  Fqn,
  Groups,
  IntersectionType,
  isDto,
  knownFqns,
  MergePatchType,
  OmitType,
  Output,
  parseInput,
  PartialType,
  PickType,
  Strict,
  RequiredType,
  Pii,
  Secret,
  ServerSet,
  redact,
  ruleSets,
  transform,
  ValidateIf,
  ValidationError,
  VIEW,
  Input,
  PipelineSettings,
  TypeSyntaxError,
  TypeCheckError,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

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
  @Field('leyyo.core.PlainText')
  name!: string;
  @Field('leyyo.core.PlainText')
  @Expose(UserView, 'admin', 'self')
  phone!: string;
  @Field('leyyo.core.PlainText')
  @Expose(true, 'admin')
  note!: string;
  @Field('leyyo.core.PlainText')
  @Expose('dto.test.ReportView', 'full')
  stats!: string;
  @Field('leyyo.core.PlainText')
  @Exclude()
  passwordHash!: string;
}

const user = cast<UserDto>(
  { name: 'Ann', phone: '555', note: 'n', stats: 's', passwordHash: 'h' },
  UserDto,
);

describe('rule sets', () => {
  test('[common-t459] a set and its keys have FQNs', () => {
    assert.equal(UserView.fqn, 'dto.test.UserView');
    assert.equal(findByFqn('dto.test.UserView'), UserView);
    assert.equal(UserView.keyFqn('admin'), 'dto.test.UserView.admin');
    assert.equal(UserView.has('admin'), true);
    assert.equal(UserView.isDefault, true);
    assert.equal(ReportView.isDefault, false);
  });

  test('[common-t2023] the known FQNs hold every named target', () => {
    const fqns = new Set(knownFqns());
    assert.ok(fqns.has('dto.test.UserView'));
    assert.ok(!fqns.has('dto.test.Missing'));
  });

  test('[common-t460] refuses a second default, a duplicate, empty or dotted keys', () => {
    assert.equal(
      testTool.codeOf(() => defineView(true, 'dto.test.Other', 'a')),
      'leyyo.core.rule-set.second-default',
    );
    assert.equal(
      testTool.codeOf(() => defineView('dto.test.UserView', 'a')),
      'leyyo.core.rule-set.duplicate',
    );
    assert.equal(
      testTool.codeOf(() => defineView('dto.test.Empty')),
      'leyyo.core.rule-set.invalid',
    );
    assert.equal(
      testTool.codeOf(() => defineView('dto.test.Dotted', 'a.b')),
      'leyyo.core.rule-set.invalid',
    );
  });

  test('[common-t461] resolves a set by itself, its FQN, the default or none', () => {
    assert.equal(ruleSets.resolve('view', ReportView, 'x'), ReportView);
    assert.equal(ruleSets.resolve('view', 'dto.test.ReportView', 'x'), ReportView);
    assert.equal(ruleSets.resolve('view', true, 'x'), UserView);
    assert.equal(ruleSets.resolve('group', true, 'x'), Step);
    assert.equal(ruleSets.resolve('view', false, 'x'), undefined);
    assert.equal(
      testTool.codeOf(() => ruleSets.resolve('view', 'dto.test.Missing', 'x')),
      'leyyo.core.rule-set.unknown',
    );
    assert.equal(
      testTool.codeOf(() => ruleSets.resolve('group', UserView, 'x')),
      'leyyo.core.rule-set.wrong-kind',
    );
  });
});

describe('views', () => {
  test('[common-t462] sends @Expose fields only in their views and never @Exclude ones', () => {
    const asPublic = transform(user, 'response', { view: 'public', viewSet: UserView });
    testMatch.same(
      asPublic,
      Object.assign(Object.create(UserDto.prototype) as object, { name: 'Ann' }),
    );
    const asAdmin = transform(user, 'response', { view: 'admin', viewSet: UserView }) as UserDto;
    testMatch.same(Object.keys(asAdmin), ['name', 'phone', 'note']);
    const asReport = transform(user, 'response', { view: 'full', viewSet: ReportView }) as UserDto;
    testMatch.same(Object.keys(asReport), ['name', 'stats']);
    // Logs ignore views but never show excluded fields.
    testMatch.same(Object.keys(redact(user) as UserDto), ['name', 'phone', 'note', 'stats']);
  });

  test('[common-t1921] a cast walks an array met twice once: the two fields get the same result', () => {
    class TripDto {
      @Field('leyyo.core.PlainText[]')
      tags!: string[];
      @Field('leyyo.core.PlainText[]')
      labels!: string[];
      @Field('[leyyo.core.PlainText, leyyo.core.PlainText]')
      from!: [string, string];
      @Field('[leyyo.core.PlainText, leyyo.core.PlainText]')
      to!: [string, string];
    }
    const tags = ['a', 'b'];
    const pair = ['Ankara', 'Izmir'];
    const trip = cast<TripDto>({ tags, labels: tags, from: pair, to: pair }, TripDto);
    assert.equal(trip.tags, trip.labels);
    assert.equal(trip.from, trip.to);
    testMatch.same(trip.from, ['Ankara', 'Izmir']);
  });

  test('[common-t463] rejects keys outside their set and notes unchecked ones', () => {
    class BadView {
      @Field('leyyo.core.PlainText')
      @Expose(UserView, 'root' as 'admin')
      secret!: string;
    }
    assert.equal(
      testTool.codeOf(() => cast({ secret: 'x' }, BadView)),
      'leyyo.core.rule-set.unknown-key',
    );
    class Unbound {
      @Field('leyyo.core.PlainText')
      @Expose(false, 'beta')
      flag!: string;
    }
    testMatch.same(
      Object.keys(transform(cast({ flag: 'x' }, Unbound), 'response', { view: 'beta' }) as object),
      ['flag'],
    );
    assert.ok(ruleSets.unboundUses.includes('Unbound.flag'));
  });

  test('[common-t464] handlers send their default view or the one a middleware picked', async () => {
    const hostDef = defineHost({ fqn: 'dto.test.Api', context: 'http' });
    const Api = hostDef.factory(() => hostDef.decorate());
    const getDef = defineEndpoint({ fqn: 'dto.test.Get', context: 'http' });
    const Get = getDef.factory(() => getDef.decorate());
    @Api()
    class UserApi {
      @Get()
      @Output(UserDto, { view: 'public' })
      read(): UserDto {
        return user;
      }
      @Get()
      @Output(UserDto, { view: 'publik' })
      typo(): UserDto {
        return user;
      }
    }
    const plan = compileHandler(UserApi, 'read', {
      container: new Container({ classes: [UserApi] }),
      pipeline: new PipelineSettings(),
    });
    testMatch.like((await plan.invoke(undefined)).ok && (await plan.invoke(undefined)), {
      body: { name: 'Ann' },
    });
    const asAdmin = await plan.invoke(undefined, (ctx: HandlerContext) => {
      ctx.set(VIEW, 'admin');
    });
    testMatch.like(asAdmin, { body: { name: 'Ann', phone: '555', note: 'n' } });
    assert.equal(
      testTool.codeOf(() => compileHandler(UserApi, 'typo')),
      'leyyo.core.rule-set.unknown-key',
    );
  });

  test('[common-t465] reads @Secret fields from input and never sends them', () => {
    class AccountDto {
      @Field('leyyo.core.PlainText')
      name!: string;
      @Field('leyyo.core.PlainText')
      @Secret()
      apiKey!: string;
    }
    const account = parseInput<AccountDto>({ name: 'Kestrel', apiKey: 'kp_test_1' }, AccountDto);
    assert.equal(account.apiKey, 'kp_test_1');
    testMatch.same(Object.keys(transform(account, 'response') as object), ['name']);
    testMatch.same(Object.keys(transform(account, 'response', { view: 'admin' }) as object), [
      'name',
    ]);
    testMatch.like(redact(account), { name: 'Kestrel', apiKey: '***' });
  });
});

describe('groups and conditions', () => {
  class CompanyDto {
    @Field('leyyo.core.PlainText')
    kind!: string;
    @Field('leyyo.core.PlainText | undefined')
    @Groups(Step, 'create')
    @Required()
    taxNo: string | undefined;
    @Field('leyyo.core.PlainText | undefined')
    @ValidateIf((input) => input['kind'] === 'company')
    @Required()
    title: string | undefined;
  }

  test('[common-t466] runs grouped validators only in their groups', () => {
    assert.doesNotThrow(() => parseInput({ kind: 'person' }, CompanyDto, { groups: ['update'] }));
    assert.doesNotThrow(() => parseInput({ kind: 'person' }, CompanyDto));
    const error = (() => {
      try {
        parseInput({ kind: 'person' }, CompanyDto, { groups: ['create'] });
      } catch (e) {
        return e as ValidationError;
      }
      return undefined;
    })();
    testMatch.same(
      error?.items.map((i) => i.params['path']),
      ['$.taxNo'],
    );
  });

  test('[common-t467] runs conditional validators only when the condition holds', () => {
    assert.doesNotThrow(() => parseInput({ kind: 'person' }, CompanyDto));
    assert.throws(() => parseInput({ kind: 'company' }, CompanyDto), ValidationError);
    assert.doesNotThrow(() => parseInput({ kind: 'company', title: 'Acme' }, CompanyDto));
  });

  const Trim = definePipe({
    fqn: 'dto.test.Trim',
    mode: 'beforeCast',
    transform: (value) => (typeof value === 'string' ? value.trim() : value),
  });
  const pathsOf = (fn: () => unknown): unknown =>
    (testTool.errorOf(fn) as ValidationError | undefined)?.items.map((i) => i.params['path']);

  test('[common-t1599] a condition reads the cast value, so a raw shape cannot skip the check', () => {
    class AccountDto {
      @Field('leyyo.core.PlainText')
      @Trim()
      kind!: string;
      @Field('boolean')
      isCompany = false;
      @Field('leyyo.core.PlainText | undefined')
      @ValidateIf((input) => input['kind'] === 'company' || input['isCompany'] === true)
      @Required()
      title: string | undefined;
    }
    // The abuse: ' company ' and "true" fail the condition on the raw input, while the handler
    // gets 'company' and true.
    testMatch.same(
      pathsOf(() => parseInput({ kind: ' company ' }, AccountDto)),
      ['$.title'],
    );
    testMatch.same(
      pathsOf(() => parseInput({ kind: 'person', isCompany: 'true' }, AccountDto)),
      ['$.title'],
    );
    assert.equal(parseInput<AccountDto>({ kind: ' person ' }, AccountDto).kind, 'person');
  });

  test('[common-t1600] undeclared and server-set input never steer a condition', () => {
    class RefundDto {
      @Field('leyyo.core.PlainText')
      @ServerSet()
      role = 'user';
      @Field('leyyo.core.PlainText | undefined')
      @ValidateIf((input) => input['role'] !== 'admin' && input['trusted'] !== true)
      @Required()
      reason: string | undefined;
    }
    // The abuse: a caller claims the role the server sets, or adds a key the DTO drops.
    testMatch.same(
      pathsOf(() => parseInput({ role: 'admin' }, RefundDto)),
      ['$.reason'],
    );
    testMatch.same(
      pathsOf(() => parseInput({ trusted: true }, RefundDto)),
      ['$.reason'],
    );
    assert.equal(parseInput<RefundDto>({ reason: 'late' }, RefundDto).reason, 'late');
  });

  test('[common-t1601] a condition sees later fields, and is not asked when a field failed', () => {
    let asked = 0;
    class OrderDto {
      @Field('leyyo.core.PlainText | undefined')
      @ValidateIf((input) => {
        asked += 1;
        return (input['count'] as number) > 1;
      })
      @Required()
      note: string | undefined;
      @Field('leyyo.core.Integer')
      count = 1;
    }
    testMatch.same(
      pathsOf(() => parseInput({ count: '3' }, OrderDto)),
      ['$.note'],
    );
    assert.equal(asked, 1);
    assert.doesNotThrow(() => parseInput({}, OrderDto));
    assert.equal(asked, 2);
    // A wrong count leaves the object incomplete: only the count is reported.
    testMatch.same(
      pathsOf(() => parseInput({ count: 'many' }, OrderDto)),
      ['$.count'],
    );
    assert.equal(asked, 2);
  });

  test('[common-t468] @Input checks its groups against the set', () => {
    const hostDef = defineHost({ fqn: 'dto.test.GroupApi', context: 'http' });
    const Api = hostDef.factory(() => hostDef.decorate());
    const postDef = defineEndpoint({ fqn: 'dto.test.Post', context: 'http' });
    const Post = postDef.factory(() => postDef.decorate());
    @Api()
    class CompanyApi {
      @Post()
      @Input(CompanyDto, { groups: ['craete'] })
      create(): void {
        // never called
      }
    }
    assert.equal(
      testTool.codeOf(() => compileHandler(CompanyApi, 'create')),
      'leyyo.core.rule-set.unknown-key',
    );
  });
});

describe('server-set fields', () => {
  test('[common-t1651] a client never sets them, also in nested DTOs; a trusted cast keeps them', () => {
    class StampDto {
      @Field('leyyo.core.PlainText | undefined')
      @ServerSet()
      id: string | undefined;
      @Field('leyyo.core.PlainText')
      note!: string;
    }
    class LedgerDto {
      @Field('leyyo.core.PlainText | undefined')
      @ServerSet()
      id: string | undefined;
      @Field(StampDto)
      head!: StampDto;
      @Field(generic('List', StampDto))
      stamps!: StampDto[];
    }
    const input = {
      id: 'l-1',
      head: { id: 's-1', note: 'a' },
      stamps: [{ id: 's-2', note: 'b' }],
    };
    const parsed = parseInput<LedgerDto>(input, LedgerDto);
    assert.equal(parsed.id, undefined);
    assert.equal(parsed.head.id, undefined);
    assert.equal(parsed.stamps[0]?.id, undefined);
    assert.equal(parsed.head.note, 'a');
    assert.equal(cast<LedgerDto>(input, LedgerDto).head.id, undefined);
    const trusted = cast<LedgerDto>(input, LedgerDto, { trusted: true });
    assert.equal(trusted.id, 'l-1');
    assert.equal(trusted.head.id, 's-1');
    assert.equal(trusted.stamps[0]?.id, 's-2');
  });
});

describe('mapped types', () => {
  class CreateUserDto {
    @Field('leyyo.core.PlainText')
    @Required()
    @MinLength(3)
    name!: string;
    @Field('leyyo.core.PlainText')
    @Pii()
    email!: string;
    @Field('leyyo.core.Integer')
    age = 18;
  }

  test('[common-t469] PartialType makes every field optional and keeps the other rules', () => {
    class UpdateUserDto extends PartialType(CreateUserDto) {
      @Field('boolean | undefined')
      isActive: boolean | undefined;
    }
    assert.equal(isDto(UpdateUserDto), true);
    const update = parseInput<UpdateUserDto>({ email: 'a@b.c' }, UpdateUserDto);
    assert.ok(update instanceof UpdateUserDto);
    // No default: a missing field stays missing.
    assert.equal(update.age, undefined);
    assert.throws(() => parseInput({ name: 'ab' }, UpdateUserDto), ValidationError);
    assert.equal((redact(update) as UpdateUserDto).email, '***');
  });

  test('[common-t1982] MergePatchType takes null on every field and a merge patch of a nested DTO; arrays stay whole', () => {
    @Fqn('dto.test.MergeAddress')
    class MergeAddress {
      @Field('leyyo.core.PlainText')
      street!: string;
      @Field('leyyo.core.PlainText')
      city!: string;
    }
    @Fqn('dto.test.MergeShop')
    class MergeShop {
      @Field('leyyo.core.PlainText')
      name!: string;
      @Field('dto.test.MergeAddress')
      address!: MergeAddress;
      @Field('dto.test.MergeAddress[] | undefined')
      branches?: MergeAddress[];
    }
    const Patch = MergePatchType(MergeShop);
    assert.equal(isDto(Patch), true);
    // One member of the nested object, without the others it requires.
    const nested = parseInput<Record<string, unknown>>({ address: { city: 'Lyon' } }, Patch);
    assert.deepEqual({ ...(nested['address'] as object) }, { city: 'Lyon' });
    // null clears, also a required field and a member of the nested object.
    const cleared = parseInput<Record<string, unknown>>(
      { name: null, address: { street: null } },
      Patch,
    );
    assert.equal(cleared['name'], null);
    assert.deepEqual({ ...(cleared['address'] as object) }, { street: null });
    // A missing field stays missing.
    assert.equal(Object.hasOwn(parseInput<object>({}, Patch), 'name'), false);
    // An array replaces the stored one whole, so its items are checked as full addresses.
    assert.throws(() => parseInput({ branches: [{ city: 'Lyon' }] }, Patch), ValidationError);
    // The same through a type expression.
    class Holder {
      @Field('MergePatch<dto.test.MergeShop>')
      patch!: Partial<MergeShop>;
    }
    const held = parseInput<Holder>({ patch: { address: { street: 'Rue 1' } } }, Holder);
    assert.deepEqual({ ...(held.patch.address as object) }, { street: 'Rue 1' });
  });

  test('[common-t1361] a mapped type keeps @Strict and the class rules of its base; PartialType drops the ones that check empty input', () => {
    const NameOrEmail = defineValidator({
      fqn: 'dto.test.NameOrEmail',
      message: 'Name or email',
      targets: ['field', 'class'],
      check: (value) => {
        const input = value as { name?: unknown; email?: unknown };
        return input.name === undefined && input.email === undefined ? {} : undefined;
      },
    });
    @Strict()
    @NameOrEmail()
    class ContactDto {
      @Field('leyyo.core.PlainText | undefined')
      name: string | undefined;
      @Field('leyyo.core.PlainText | undefined')
      email: string | undefined;
    }
    class UpdateContactDto extends PartialType(ContactDto) {}
    const NameOnly = PickType(ContactDto, ['name']);
    for (const cls of [UpdateContactDto, NameOnly]) {
      assert.throws(() => parseInput({ name: 'Ann', extra: 1 }, cls), ValidationError);
      assert.throws(() => parseInput({}, cls), ValidationError);
      assert.ok(parseInput({ name: 'Ann' }, cls));
    }
  });

  test('[common-t1606] the class rules check what a caller sends, never an answer', () => {
    const StartBeforeEnd = defineValidator({
      fqn: 'dto.test.StartBeforeEnd',
      message: 'Start before end',
      targets: ['class'],
      check: (value) => {
        const input = value as { start: number; end: number };
        return input.start <= input.end ? undefined : {};
      },
    });
    @StartBeforeEnd()
    class RangeDto {
      @Field('leyyo.core.Integer')
      start = 0;
      @Field('leyyo.core.Integer')
      end = 0;
    }
    // A stored range that breaks the rule now is still answered as it is.
    testMatch.like(cast({ start: 5, end: 1 }, RangeDto, { side: 'output' }), { start: 5, end: 1 });
    // A caller's broken range fails with the rule and its path, through cast and parseInput.
    const error = testTool.errorOf(() => cast({ start: 5, end: 1 }, RangeDto));
    assert.ok(error instanceof TypeCheckError);
    testMatch.same(
      error.items.map((i) => [i.params['rule'], i.params['path']]),
      [['dto.test.StartBeforeEnd', '$']],
    );
    assert.throws(() => parseInput({ start: 5, end: 1 }, RangeDto), ValidationError);
  });

  test('[common-t470] PickType and OmitType keep rules and defaults of the chosen fields', () => {
    class NameDto extends PickType(CreateUserDto, ['name', 'age']) {}
    class PublicDto extends OmitType(CreateUserDto, ['email']) {}
    testMatch.same(Object.keys(cast<NameDto>({ name: 'Ann' }, NameDto)), ['age', 'name']);
    assert.equal(cast<PublicDto>({ name: 'Ann' }, PublicDto).age, 18);
    assert.throws(() => parseInput({ name: 'A' }, NameDto), ValidationError);
    assert.equal(
      testTool.codeOf(() => PickType(CreateUserDto, ['nope' as 'name'])),
      'leyyo.core.dto.unknown-field',
    );
  });

  test('[common-t471] IntersectionType joins two DTOs and refuses shared fields', () => {
    class AddressDto {
      @Field('leyyo.core.PlainText')
      city!: string;
    }
    class SignupDto extends IntersectionType(CreateUserDto, AddressDto) {}
    const signup = cast<SignupDto>({ name: 'Ann', email: 'a@b.c', city: 'Rome' }, SignupDto);
    assert.equal(signup.city, 'Rome');
    assert.equal(signup.age, 18);
    assert.equal(
      testTool.codeOf(() => IntersectionType(CreateUserDto, CreateUserDto)),
      'leyyo.core.dto.field-conflict',
    );
  });

  test('[common-t1603] PartialType drops the pipes marked isDefault and keeps the others', () => {
    const Fallback = definePipe<string>({
      fqn: 'dto.test.Fallback',
      mode: 'beforeCast',
      isDefault: true,
      transform: (value, fallback) => value ?? fallback,
    });
    const Lower = definePipe({
      fqn: 'dto.test.Lower',
      mode: 'beforeCast',
      transform: (value) => (typeof value === 'string' ? value.toLowerCase() : value),
    });
    class SettingsDto {
      @Field('leyyo.core.PlainText')
      @Fallback('light')
      @Lower()
      theme!: string;
    }
    class PatchSettingsDto extends PartialType(SettingsDto) {}
    assert.equal(parseInput<SettingsDto>({}, SettingsDto).theme, 'light');
    // The abuse: a PATCH that leaves theme out would reset it to the default.
    assert.equal(Object.hasOwn(parseInput<object>({}, PatchSettingsDto), 'theme'), false);
    assert.equal(parseInput<SettingsDto>({ theme: 'DARK' }, PatchSettingsDto).theme, 'dark');
  });

  test('[common-t1722] an optional field left out or sent as null is absent from the input', () => {
    class BikeDto {
      @Field('leyyo.core.PlainText')
      name!: string;

      @Field('boolean | undefined')
      isElectric?: boolean;
    }
    const stored = { name: 'old', isElectric: true };
    for (const body of [{ name: 'new' }, { name: 'new', isElectric: null }]) {
      const input = parseInput<BikeDto>(body, BikeDto);
      assert.equal(Object.hasOwn(input, 'isElectric'), false);
      testMatch.same(Object.assign({}, stored, input), { name: 'new', isElectric: true });
    }
  });

  test('[common-t1733] a JSON input takes the types JSON has only as they are; text fields stay lenient', () => {
    class RideDto {
      @Field('boolean')
      isElectric!: boolean;

      @Field('leyyo.core.Integer')
      riders!: number;

      @Field('date')
      at!: Date;

      @Field('leyyo.core.Integer')
      page!: number;
    }
    const body = { isElectric: 'yes', riders: '22', at: '2026-12-03', page: '2' };
    // A JSON body: "yes" and "22" are refused, the date still reads, the query field stays lenient.
    const error = testTool.errorOf(() =>
      parseInput(body, RideDto, { json: { except: new Set(['page']) } }),
    ) as ValidationError;
    testMatch.same(
      error.items.map((i) => i.params['path']),
      ['$.isElectric', '$.riders'],
    );
    const ok = parseInput<RideDto>(
      { isElectric: true, riders: 22, at: '2026-12-03', page: '2' },
      RideDto,
      { json: { except: new Set(['page']) } },
    );
    assert.equal(ok.page, 2);
    assert.ok(ok.at instanceof Date);
    // Without the mark (a query, a form), every value is read leniently, as before.
    const loose = parseInput<RideDto>(body, RideDto);
    assert.equal(loose.isElectric, true);
    assert.equal(loose.riders, 22);
  });

  test('[common-t1762] a JSON string is still trimmed into PlainText; a number is no text there', () => {
    class ListingDto {
      @Field('leyyo.core.PlainText')
      name!: string;
    }
    const json = { json: { except: new Set<string>() } };
    assert.equal(
      parseInput<ListingDto>({ name: '  Old Rondine ' }, ListingDto, json).name,
      'Old Rondine',
    );
    // Blank is still refused, and a JSON number is not taken as a text.
    for (const name of ['   ', 22]) {
      assert.ok(
        testTool.errorOf(() => parseInput({ name }, ListingDto, json)) instanceof ValidationError,
      );
    }
  });

  test('[common-t1332] RequiredType keeps the defaults of its base, none from a PartialType', () => {
    class FullDto extends RequiredType(CreateUserDto) {}
    class RequiredAgainDto extends RequiredType(PartialType(CreateUserDto)) {}
    assert.equal(cast<FullDto>({ name: 'Ann', email: 'a@b.c' }, FullDto).age, 18);
    // No default to fall back on: the required age must be sent.
    assert.throws(() => cast({ name: 'Ann', email: 'a@b.c' }, RequiredAgainDto), TypeCheckError);
    assert.equal(
      cast<RequiredAgainDto>({ name: 'Ann', email: 'a@b.c', age: 30 }, RequiredAgainDto).age,
      30,
    );
  });
});

class ItemDto {
  @Field('leyyo.core.PlainText')
  @MinLength(2)
  name!: string;
}

@Dto({ params: ['T'] })
class PageDto<T> {
  @Field('T[]')
  items!: T[];
  @Field('leyyo.core.Integer')
  total = 0;
}

describe('generic DTOs', () => {
  test('[common-t472] a use gives the type argument; its fields are cast and validated with it', () => {
    const page = parseInput<PageDto<ItemDto>>(
      { items: [{ name: 'ab' }], total: '1' },
      generic(PageDto, ItemDto),
    );
    assert.ok(page instanceof PageDto);
    assert.ok(page.items[0] instanceof ItemDto);
    assert.equal(page.total, 1);
    let error: unknown;
    try {
      parseInput({ items: [{ name: 'a' }] }, generic(PageDto, ItemDto));
    } catch (e) {
      error = e;
    }
    assert.ok(error instanceof ValidationError);
    testMatch.like(error.items[0]?.params, {
      path: '$.items[0].name',
      rule: 'dto.test.MinLength',
    });
  });

  test('[common-t473] arguments nest; a generic DTO needs them all, and only named types take them', () => {
    const nested = cast<PageDto<PageDto<ItemDto>>>(
      { items: [{ items: [{ name: 'xy' }] }] },
      generic(PageDto, generic(PageDto, ItemDto)),
    );
    assert.ok(nested.items[0]?.items[0] instanceof ItemDto);
    assert.equal(
      testTool.codeOf(() => cast({ items: [] }, PageDto)),
      'leyyo.core.type.arity',
    );
    assert.equal(
      testTool.codeOf(() => generic('string[]', ItemDto)),
      'leyyo.core.type.not-generic',
    );
  });

  test('[common-t474] a subclass fixes the parameter with bind and is used without arguments', () => {
    @Dto({ bind: { T: ItemDto } })
    class ItemPage extends PageDto<ItemDto> {}
    const page = cast<ItemPage>({ items: [{ name: 'cd' }] }, ItemPage);
    assert.ok(page.items[0] instanceof ItemDto);
  });

  test('[common-t475] a mapped type keeps the open parameters of its base', () => {
    const PartialPage = PartialType(PageDto);
    const page = cast<{ items?: ItemDto[] }>(
      { items: [{ name: 'ef' }] },
      generic(PartialPage, ItemDto),
    );
    assert.ok(page.items?.[0] instanceof ItemDto);
  });

  test('[common-t476] type parameters are unique PascalCase names', () => {
    assert.equal(
      testTool.codeOf(() => Dto({ params: ['t'] })),
      'leyyo.core.dto.invalid-param',
    );
    assert.equal(
      testTool.codeOf(() => Dto({ params: ['T', 'T'] })),
      'leyyo.core.dto.invalid-param',
    );
  });
});

describe('fields without a type', () => {
  test('[common-t477] @Field() fails until leyyo fill writes the type, naming the field', () => {
    const define = (): unknown =>
      class RiderDto {
        @Field()
        riderAge!: number;
      };
    assert.equal(testTool.codeOf(define), 'leyyo.core.dto.no-type');
    assert.throws(define, /@Field\(\) of riderAge has no type yet/);
  });

  test('[common-t478] a type expression that does not parse fails as the class is defined', () => {
    const define = (): unknown =>
      class RiderDto {
        @Field('Map<leyyo.core.Integer, >')
        riderAge!: number;
      };
    assert.throws(define, (e: unknown) => {
      assert.ok(e instanceof DeveloperError);
      assert.equal(
        testTool.codeOf(() => define()),
        'leyyo.core.dto.invalid-type',
      );
      testMatch.like(e.params, { member: 'riderAge', column: 25 });
      assert.ok(e.params['cause'] instanceof TypeSyntaxError);
      return true;
    });
    // Names are resolved at the first use, so a type defined later still works.
    class LaterDto {
      @Field('velo.rides.NotYetDefined')
      ride!: unknown;
    }
    assert.ok(LaterDto);
  });
});
