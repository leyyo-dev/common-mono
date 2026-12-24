import { strict as assert } from 'node:assert';
import { inspect } from 'node:util';
import { describe, test, vi } from 'vitest';
import {
  BaseError,
  DeveloperError,
  ErrorDef,
  Field,
  parseInput,
  Pii,
  logger,
  MultipleError,
  setErrorWatcher,
  type ErrorParams,
  type SerializedError,
  type SerializedMultipleError,
  isPlainObject,
} from '@leyyo/core';
import { testMatch } from '@leyyo/core/testing';
import { MAX_CAUSE_DEPTH } from '../src/errors/constants.ts';
import { setOwn } from '../src/errors/param-tool.ts';
import type { ErrorResponse } from '@leyyo/core/wire';
import { readFileSync } from 'node:fs';

class UserNotFoundError extends BaseError {
  static override readonly defParams: ErrorParams = { $status: 404, $code: 'USER_NOT_FOUND' };
}
class AdminNotFoundError extends UserNotFoundError {
  static override readonly defParams: ErrorParams = {
    ...UserNotFoundError.defParams,
    $code: 'ADMIN_NOT_FOUND',
  };
}
class DbError extends BaseError {
  static override readonly defParams: ErrorParams = { $status: 503, $code: 'DB_UNAVAILABLE' };
}
class ServiceError extends BaseError {}
class GoneError extends BaseError {
  static override readonly defMessage: string = 'Resource is gone';
}
class PlainLibError extends Error {} // a library error that never sets `name`

describe('constructor', () => {
  test('[common-t525] name is the subclass name', () => {
    const err = new UserNotFoundError('x');
    assert.equal(err.name, 'UserNotFoundError');
    assert.ok(err instanceof UserNotFoundError);
    assert.ok(err instanceof BaseError);
    assert.ok(err instanceof Error);
  });

  test('[common-t526] defParams are merged with params', () => {
    const err = new UserNotFoundError('x', { userId: 42 });
    assert.deepEqual(err.params, { userId: 42, $status: 404, $code: 'USER_NOT_FOUND' });
  });

  test('[common-t527] an explicitly passed value overrides the default', () => {
    const err = new UserNotFoundError('x', { $code: 'USER_DELETED' });
    assert.equal(err.params['$status'], 404);
    assert.equal(err.params['$code'], 'USER_DELETED');
  });

  test('[common-t528] defParams are inherited and can be partially overridden', () => {
    const err = new AdminNotFoundError('x');
    assert.equal(err.params['$status'], 404);
    assert.equal(err.params['$code'], 'ADMIN_NOT_FOUND');
  });

  test('[common-t529] params is an empty object when not given', () => {
    assert.deepEqual(new ServiceError('x').params, {});
  });

  test('[common-t530] params can be passed without a message', () => {
    const err = new ServiceError({ userId: 42 });
    assert.equal(err.message, '');
    assert.deepEqual(err.params, { userId: 42 });
  });

  test('[common-t531] defMessage is used when no message is given', () => {
    assert.equal(new GoneError().message, 'Resource is gone');
    assert.equal(new GoneError({ id: 1 }).message, 'Resource is gone');
    assert.equal(new GoneError(undefined, { id: 1 }).message, 'Resource is gone');
  });

  test('[common-t532] an explicitly passed message overrides defMessage', () => {
    assert.equal(new GoneError('Order is gone').message, 'Order is gone');
  });

  test('[common-t533] defMessage is inherited', () => {
    class OrderGoneError extends GoneError {}
    assert.equal(new OrderGoneError().message, 'Resource is gone');
  });

  test('[common-t534] defMessage shows up in the stack header', () => {
    assert.match(new GoneError().stack ?? '', /^GoneError: Resource is gone\n/);
  });

  test('[common-t535] a developer error takes its code as the message, with or without params', () => {
    const short = new DeveloperError('sales.order.reserved-key', { key: 'userId' });
    assert.equal(short.message, 'sales.order.reserved-key');
    assert.deepEqual(short.params, { key: 'userId', $code: 'sales.order.reserved-key' });
    const long = new DeveloperError('sales.order.reserved-key', 'userId is reserved', {
      key: 'userId',
    });
    assert.equal(long.message, 'userId is reserved');
    assert.deepEqual(long.params, { key: 'userId', $code: 'sales.order.reserved-key' });
  });
});

describe('params flattening', () => {
  test('[common-t536] params.params never occurs', () => {
    const err = new ServiceError('x', { a: 1, params: { b: 2, params: { c: 3 } } });
    assert.deepEqual(err.params, { a: 1, b: 2, c: 3 });
  });

  test('[common-t537] conflicting fields become a deduplicated array, outer to inner', () => {
    const err = new ServiceError('x', {
      code: 'E1',
      id: 5,
      params: { code: 'E2', id: 5, params: { code: 'E1' } },
    });
    assert.deepEqual(err.params, { code: ['E1', 'E2'], id: 5 });
  });

  test('[common-t538] arrays are merged as sets of values', () => {
    const err = new ServiceError('x', { tags: 'c', params: { tags: ['a', 'b', 'c'] } });
    assert.deepEqual(err.params['tags'], ['c', 'a', 'b']);
  });

  test('[common-t539] for $-prefixed fields the outer level wins', () => {
    const err = new ServiceError('x', { $status: 500, params: { $status: 404 } });
    assert.equal(err.params['$status'], 500);
  });

  test('[common-t540] a params value that is not a plain object becomes $params', () => {
    const err = new ServiceError('x', { params: 'abc' });
    assert.deepEqual(err.params, { $params: 'abc' });
  });

  test('[common-t541] circular params do not throw', () => {
    const params: ErrorParams = { a: 1 };
    params['params'] = params;
    assert.deepEqual(new ServiceError('x', params).params, { a: 1 });
  });

  test('[common-t542] keys named like prototype members behave normally', () => {
    const err = new ServiceError('x', { toString: 'a' });
    assert.equal(Object.getOwnPropertyDescriptor(err.params, 'toString')?.value, 'a');
  });
});

describe('cast and from', () => {
  test('[common-t543] cast returns any BaseError as is', () => {
    const innerError = new UserNotFoundError('x');
    assert.equal(DbError.cast(innerError), innerError);
  });

  test('[common-t544] from returns only its ownError type as is', () => {
    const ownError = new DbError('x');
    assert.equal(DbError.from(ownError), ownError);

    const other = new UserNotFoundError('x');
    const wrapped = DbError.from(other);
    assert.notEqual(wrapped, other);
    assert.ok(wrapped instanceof DbError);
  });

  test('[common-t545] a native error is wrapped and its own fields move to sensitive', () => {
    const native = Object.assign(new Error('connect ECONNREFUSED'), {
      code: 'ECONNREFUSED',
      errno: -111,
    });
    const err = DbError.from(native);
    assert.equal(err.message, 'connect ECONNREFUSED');
    assert.deepEqual(err.params, { $status: 503, $code: 'DB_UNAVAILABLE' });
    assert.deepEqual(err.sensitive, { code: 'ECONNREFUSED', errno: -111 });
    assert.ok(!('cause' in err));
  });

  test('[common-t546] the wrapper has its own defParams; the inner params stay on the cause', () => {
    const inner = new UserNotFoundError('x', { userId: 42 });
    const err = DbError.from(inner);
    assert.deepEqual(err.params, { $status: 503, $code: 'DB_UNAVAILABLE' });
    assert.equal(err.$causes[0], inner);
  });

  test('[common-t547] a wrapper without defParams takes neither the inner values nor its class params', () => {
    const err = ServiceError.from(new UserNotFoundError('x', { userId: 42 }));
    assert.deepEqual(err.params, {});
    assert.deepEqual((err.$causes[0] as BaseError).params['userId'], 42);
  });

  test("[common-t548] the wrapped error's fields do not override defParams", () => {
    class SourcedError extends BaseError {
      static override readonly defParams: ErrorParams = { source: 'app', $code: 'APP' };
    }
    const native = Object.assign(new Error('x'), { source: 'lib', $code: 'LIB', extra: 1 });
    const err = SourcedError.from(native);
    assert.deepEqual(err.params, { source: 'app', $code: 'APP' });
    assert.deepEqual(err.sensitive, { source: 'lib', $code: 'LIB', extra: 1 });
  });

  test('[common-t549] params of a BaseError in a native cause chain are kept by the plain BaseError only', () => {
    const notFound = new UserNotFoundError('User not found', { userId: 42 });
    const lib = Object.assign(new Error('lib failed', { cause: notFound }), { code: 'E_LIB' });
    const err = ServiceError.cast(lib);
    assert.deepEqual(err.params, {});
    assert.deepEqual(err.sensitive, { code: 'E_LIB' });
    assert.deepEqual(BaseError.cast(lib).params, {
      userId: 42,
      $status: 404,
      $code: 'USER_NOT_FOUND',
    });
  });

  test('[common-t550] non-Error input', () => {
    const err = ServiceError.from('boom');
    assert.equal(err.message, 'boom');
    assert.deepEqual(err.params, {});
    assert.deepEqual(err.sensitive, { originalValue: 'boom' });
    assert.deepEqual(err.$causes, []);
    assert.match(err.stack ?? '', /^ServiceError: boom\n/);
  });

  test("[common-t551] the wrapper's defMessage wins over the wrapped message, which stays in the stack", () => {
    const err = GoneError.from(new Error('404 from upstream'));
    assert.equal(err.message, 'Resource is gone');
    assert.match(err.stack ?? '', /^GoneError: Resource is gone\n/);
    assert.match(err.stack ?? '', /\nCaused by: Error: 404 from upstream\n/);
  });

  test('[common-t552] defMessage is used for non-Error input too', () => {
    const err = GoneError.from('boom');
    assert.equal(err.message, 'Resource is gone');
    assert.deepEqual(err.sensitive['originalValue'], 'boom');
  });

  test("[common-t553] from can be given the wrapped error's message explicitly", () => {
    const native = new Error('404 from upstream');
    assert.equal(GoneError.from(native, native.message).message, '404 from upstream');
  });

  test('[common-t554] an explicit message overrides defMessage and the wrapped message', () => {
    assert.equal(GoneError.from(new Error('inner'), 'Order is gone').message, 'Order is gone');
    assert.equal(ServiceError.from(new Error('inner'), 'outer').message, 'outer');
  });

  test('[common-t555] explicit params override defParams and are merged with the wrapped fields', () => {
    const native = Object.assign(new Error('x'), { code: 'E_LIB', source: 'lib' });
    const err = DbError.from(native, 'Query failed', { $status: 500, source: 'repo' });
    assert.equal(err.message, 'Query failed');
    assert.deepEqual(err.params, { $status: 500, source: 'repo', $code: 'DB_UNAVAILABLE' });
    assert.deepEqual(err.sensitive, { code: 'E_LIB', source: 'lib' });
  });

  test('[common-t556] params can be passed without a message', () => {
    const err = GoneError.from(new Error('inner'), { id: 7 });
    assert.equal(err.message, 'Resource is gone');
    assert.deepEqual(err.params, { id: 7 });
  });

  test('[common-t557] explicit message and params are used for non-Error input too', () => {
    const err = ServiceError.from('boom', 'Unexpected value', { id: 7 });
    assert.equal(err.message, 'Unexpected value');
    assert.deepEqual(err.params, { id: 7 });
    assert.deepEqual(err.sensitive, { originalValue: 'boom' });
  });

  test('[common-t558] cast accepts message and params when wrapping', () => {
    const err = DbError.cast(new Error('inner'), 'Query failed', { $status: 500 });
    assert.ok(err instanceof DbError);
    assert.equal(err.message, 'Query failed');
    assert.equal(err.params['$status'], 500);
  });

  test('[common-t559] message and params are ignored when the error is returned as is', () => {
    const ownError = new DbError('original');
    assert.equal(DbError.from(ownError, 'ignored', { a: 1 }), ownError);
    const other = new UserNotFoundError('original');
    assert.equal(DbError.cast(other, 'ignored'), other);
    assert.equal(other.message, 'original');
  });
});

describe('$causes', () => {
  test('[common-t560] the native cause chain is collected nearest first', () => {
    const root = new PlainLibError('root');
    const mid = new TypeError('mid', { cause: root });
    const err = ServiceError.from(mid);
    assert.deepEqual(err.$causes, [mid, root]);
  });

  test('[common-t561] a BaseError chain is inherited', () => {
    const native = new Error('native');
    const db = DbError.from(native);
    const svc = ServiceError.from(db);
    assert.deepEqual(svc.$causes, [db, native]);
  });

  test('[common-t562] the chain of a BaseError inside a native cause is inherited', () => {
    const native = new Error('pg down');
    const db = DbError.from(native);
    const lib = new Error('repo failed', { cause: db });
    assert.deepEqual(ServiceError.from(lib).$causes, [lib, db, native]);
  });

  test('[common-t563] the chain is limited and the root cause is kept', () => {
    const root = new Error('root');
    let err: BaseError = ServiceError.from(root);
    for (let index = 0; index < 25; index++) err = (index % 2 ? ServiceError : DbError).from(err);
    assert.equal(err.$causes.length, MAX_CAUSE_DEPTH);
    assert.equal(err.$causes.at(-1), root);
  });

  test('[common-t564] $causes and name do not show up in console output', () => {
    const err = DbError.from(new Error('native'));
    const out = inspect(err);
    assert.ok(!out.includes('$causes'));
    assert.ok(out.includes('DB_UNAVAILABLE'));
  });
});

describe('stack', () => {
  function makeChain(): BaseError {
    function repoFind() {
      try {
        throw new Error('connect ECONNREFUSED');
      } catch (e) {
        throw DbError.from(e);
      }
    }
    function controllerGet() {
      try {
        repoFind();
      } catch (e) {
        throw ServiceError.from(e);
      }
    }
    try {
      controllerGet();
    } catch (e) {
      assert.ok(e instanceof BaseError);
      return e;
    }
    assert.fail('makeChain should have thrown');
  }

  test('[common-t565] the header carries the new error name and the chain is joined with Caused by', () => {
    const stack = makeChain().stack ?? '';
    assert.match(stack, /^ServiceError: connect ECONNREFUSED\n/);
    assert.match(stack, /\nCaused by: DbError: connect ECONNREFUSED\n/);
    assert.match(stack, /\nCaused by: Error: connect ECONNREFUSED\n/);
  });

  test('[common-t2014] a new error captures its stack once, from where it was made, and leaves the stack limit as it was', () => {
    const limit = Error.stackTraceLimit;
    function makeGone(): GoneError {
      return new GoneError();
    }
    const error = makeGone();
    assert.equal(Error.stackTraceLimit, limit);
    const stack = error.stack ?? '';
    assert.match(stack, /^GoneError: Resource is gone\n {4}at /);
    assert.match(stack, /at makeGone/);
    assert.doesNotMatch(stack, /at new BaseError|at new GoneError/);
    const revived = ServiceError.from(new Error('lost'));
    assert.equal(Error.stackTraceLimit, limit);
    assert.match(revived.stack ?? '', /^ServiceError: lost\n {4}at /);
  });

  test('[common-t566] the wrap point shows up in the stack, the from frame does not', () => {
    const stack = makeChain().stack ?? '';
    assert.match(stack, /at controllerGet/);
    assert.match(stack, /at repoFind/);
    assert.ok(!/at (Function\.|BaseError\.)?from /.test(stack));
  });

  test('[common-t567] common frames are trimmed', () => {
    assert.match(makeChain().stack ?? '', /\.\.\. \d+ more/);
  });

  test('[common-t568] node: frames are filtered', () => {
    assert.ok(!/\(node:|at node:/.test(makeChain().stack ?? ''));
  });

  test('[common-t569] node: frames are filtered for a directly created error too', () => {
    const err = new ServiceError('x');
    assert.match(err.stack ?? '', /^ServiceError: x\n/);
    assert.ok(!/\(node:|at node:/.test(err.stack ?? ''));
  });

  test('[common-t570] Caused by sections are limited and the omitted count is correct', () => {
    let err: BaseError = ServiceError.from(new Error('root'));
    for (let index = 0; index < 25; index++) err = (index % 2 ? ServiceError : DbError).from(err);
    const stack = err.stack ?? '';
    const sections = stack.split('\nCaused by: ');
    assert.equal(sections.length, MAX_CAUSE_DEPTH + 1);
    assert.match(sections.at(-1) ?? '', /^Error: root/);
    // 27 errors in total: 1 outer + 26 causes; MAX_CAUSE_DEPTH of them are shown
    assert.match(stack, new RegExp(`\\.\\.\\. ${String(26 - MAX_CAUSE_DEPTH)} causes omitted`));
  });

  test('[common-t571] the native cause chain shows up as Caused by sections', () => {
    const root = new RangeError('root');
    const mid = new TypeError('mid', { cause: root });
    const sections = (ServiceError.from(mid).stack ?? '').split('\nCaused by: ');
    assert.equal(sections.length, 3);
    assert.match(sections[1] ?? '', /^TypeError: mid\n/);
    assert.match(sections[2] ?? '', /^RangeError: root\n/);
  });

  test('[common-t572] the stack chain of a BaseError inside a native cause is appended', () => {
    const db = DbError.from(new Error('pg down'));
    const sections = (ServiceError.from(new Error('repo failed', { cause: db })).stack ?? '').split(
      '\nCaused by: ',
    );
    assert.deepEqual(
      sections.map((section) => section.split('\n')[0]),
      ['ServiceError: repo failed', 'Error: repo failed', 'DbError: pg down', 'Error: pg down'],
    );
  });

  test('[common-t573] a circular native cause does not throw', () => {
    const first = new Error('a');
    const second = new Error('b', { cause: first });
    first.cause = second;
    const err = ServiceError.from(first);
    assert.deepEqual(err.$causes, [first, second]);
    assert.equal((err.stack ?? '').split('\nCaused by: ').length, 3);
  });

  test('[common-t574] native classes that never set name show up with their class name', () => {
    const sections = (ServiceError.from(new PlainLibError('boom')).stack ?? '').split(
      '\nCaused by: ',
    );
    assert.match(sections[1] ?? '', /^PlainLibError: boom\n/);
  });

  test('[common-t575] the header uses name and message at the time the stack is read', () => {
    class RenamedError extends BaseError {
      constructor(message: string, params?: ErrorParams) {
        super(message, params);
        this.name = 'Renamed';
      }
    }
    const err = new RenamedError('old');
    err.message = 'new';
    assert.match(err.stack ?? '', /^Renamed: new\n/);
  });

  test('[common-t576] with an empty message the header is just the name', () => {
    assert.match(new ServiceError('').stack ?? '', /^ServiceError\n/);
  });

  test('[common-t577] the stack can be assigned from outside', () => {
    const err = new ServiceError('x');
    err.stack = 'custom';
    assert.equal(err.stack, 'custom');
  });

  test('[common-t2016] every error keeps its own lazy stack: a read or an assignment of one leaves the others alone', () => {
    const first = new ServiceError('first');
    const second = new ServiceError('second');
    second.stack = 'assigned';
    assert.match(first.stack ?? '', /^ServiceError: first\n/);
    assert.equal(first.stack, first.stack);
    assert.equal(second.stack, 'assigned');
    const third = new ServiceError('third');
    assert.match(third.stack ?? '', /^ServiceError: third\n/);
    first.stack = 'changed';
    assert.equal(first.stack, 'changed');
    assert.match(third.stack ?? '', /^ServiceError: third\n/);
  });
});

describe('toJSON', () => {
  test('[common-t578] message and stack are included, $causes is written shallowly', () => {
    const err = ServiceError.from(DbError.from(new PlainLibError('boom')));
    const json = JSON.parse(JSON.stringify(err)) as SerializedError;
    assert.equal(json.name, 'ServiceError');
    assert.equal(json.message, 'boom');
    assert.equal(typeof json.stack, 'string');
    assert.deepEqual(json.$causes, [
      { name: 'DbError', message: 'boom' },
      { name: 'PlainLibError', message: 'boom' },
    ]);
  });
});

describe('MultipleError', () => {
  class EmailInvalidError extends BaseError {
    static override readonly defParams: ErrorParams = { $status: 422, field: 'email' };
  }
  class NameRequiredError extends BaseError {
    static override readonly defParams: ErrorParams = { $status: 422, field: 'name' };
  }
  class ValidationError extends MultipleError {
    static override readonly defParams: ErrorParams = { $status: 400, form: 'signup' };
  }

  test('[common-t579] of collects the items and is a BaseError', () => {
    const email = new EmailInvalidError('Email is invalid');
    const name = new NameRequiredError('Name is required');
    const err = MultipleError.of([email, name]);
    assert.ok(err instanceof MultipleError);
    assert.ok(err instanceof BaseError);
    assert.deepEqual(err.items, [email, name]);
  });

  test('[common-t580] has a default message and no params, both can be given', () => {
    const err = MultipleError.of([]);
    assert.equal(err.message, 'Multiple errors occurred');
    assert.deepEqual(err.params, {});
    const custom = MultipleError.of([], 'Validation failed', { form: 'signup' });
    assert.equal(custom.message, 'Validation failed');
    assert.deepEqual(custom.params, { form: 'signup' });
  });

  test('[common-t581] items that are not BaseErrors are wrapped', () => {
    const native = new Error('native');
    const err = MultipleError.of([native, 'boom']);
    assert.ok(err.items.every((item) => item instanceof BaseError));
    assert.equal(err.items[0]?.message, 'native');
    assert.equal(err.items.at(0)?.$causes[0], native);
    assert.equal(err.items[1]?.sensitive['originalValue'], 'boom');
  });

  test("[common-t582] $status is the items' common status", () => {
    const err = MultipleError.of([new EmailInvalidError(), new NameRequiredError()]);
    assert.equal(err.params['$status'], 422);
  });

  test('[common-t583] $status is 400 for different 4xx items and 500 if any is 5xx or has none', () => {
    assert.equal(
      MultipleError.of([new EmailInvalidError(), new UserNotFoundError()]).params['$status'],
      400,
    );
    assert.equal(MultipleError.of([new EmailInvalidError(), new DbError()]).params['$status'], 500);
    assert.equal(
      MultipleError.of([new EmailInvalidError(), new ServiceError()]).params['$status'],
      500,
    );
    assert.equal(MultipleError.of([]).params['$status'], undefined);
  });

  test('[common-t584] an explicit or default $status wins over the derived one', () => {
    const items = [new EmailInvalidError(), new DbError()];
    assert.equal(MultipleError.of(items, { $status: 409 }).params['$status'], 409);
    assert.equal(ValidationError.of(items).params['$status'], 400);
  });

  test('[common-t585] of on a subclass returns the subclass', () => {
    const err = ValidationError.of([new EmailInvalidError()]);
    assert.ok(err instanceof ValidationError);
    assert.equal(err.name, 'ValidationError');
    assert.equal(err.params['form'], 'signup');
  });

  test('[common-t586] items are hidden from console output and included in toJSON', () => {
    const err = MultipleError.of([new EmailInvalidError('Email is invalid')]);
    assert.ok(!Object.keys(err).includes('items'));
    assert.ok(!inspect(err).includes('items:'));
    const json = JSON.parse(JSON.stringify(err)) as SerializedMultipleError;
    assert.equal(json.items.length, 1);
    assert.equal(json.items[0]?.name, 'EmailInvalidError');
    assert.equal(json.items.at(0)?.params['field'], 'email');
  });

  test('[common-t587] the stack shows each item as a Suppressed section', () => {
    const err = MultipleError.of([new EmailInvalidError('Email is invalid'), new Error('native')]);
    const stack = err.stack ?? '';
    assert.match(stack, /^MultipleError: Multiple errors occurred\n/);
    assert.match(stack, /\n {4}Suppressed: EmailInvalidError: Email is invalid\n/);
    assert.match(stack, /\n {4}Suppressed: BaseError: native\n/);
    assert.match(stack, /\n {4}Caused by: Error: native/);
    // Indented Caused by sections of items are not sections of the error itself
    assert.equal(stack.split('\nCaused by: ').length, 1);
  });

  test('[common-t2117] a class marked hasFrames: false captures no frames: its stack is the header and what it wraps; a subclass may take them back', () => {
    @ErrorDef({ fqn: 'velo.shop.SizeSoldOutError', status: 409, hasFrames: false })
    class SizeSoldOutError extends BaseError {}
    @ErrorDef({ fqn: 'velo.shop.LastSizeSoldOutError', hasFrames: true })
    class LastSizeSoldOutError extends SizeSoldOutError {}

    const capture = vi.spyOn(Error, 'captureStackTrace');
    try {
      const made = new SizeSoldOutError('Size {{size}} is sold out', { size: 54 });
      assert.equal(capture.mock.calls.length, 0);
      assert.equal(made.stack, 'SizeSoldOutError: Size 54 is sold out');
      assert.equal(new SizeSoldOutError('Another').stack, 'SizeSoldOutError: Another');
      const wrapped = SizeSoldOutError.from(new Error('lost'), 'Sold out');
      assert.match(
        wrapped.stack ?? '',
        /^SizeSoldOutError: Sold out\nCaused by: Error: lost\n {4}at /,
      );
    } finally {
      capture.mockRestore();
    }
    assert.match(
      new LastSizeSoldOutError('Gone').stack ?? '',
      /^LastSizeSoldOutError: Gone\n {4}at /,
    );
    const several = MultipleError.of([new SizeSoldOutError('One'), new SizeSoldOutError('Two')]);
    assert.match(several.stack ?? '', /\n {4}at [^]*\n {4}Suppressed: SizeSoldOutError: One\n/);
  });

  test('[common-t588] a wrapped native AggregateError becomes a MultipleError in the chain', () => {
    const aggregate = new AggregateError([new Error('a'), new Error('b')], 'all failed');
    const err = DbError.from(aggregate);
    const [multiple, cause] = err.$causes;
    assert.ok(multiple instanceof MultipleError);
    assert.equal(cause, aggregate);
    assert.deepEqual(
      multiple.items.map((item) => item.message),
      ['a', 'b'],
    );
    assert.ok(!('errors' in err.params) && !('items' in err.params));
    assert.equal(err.params['$status'], 503);
    assert.match(err.stack ?? '', /\nCaused by: MultipleError: Multiple errors occurred\n/);
    assert.match(err.stack ?? '', /\n {4}Suppressed: BaseError: a\n/);
  });

  test('[common-t589] MultipleError.from turns a native AggregateError into items directly', () => {
    const err = MultipleError.from(new AggregateError([new Error('a')], 'all failed'));
    assert.equal(err.items.length, 1);
    assert.equal(err.params['$status'], 500);
    assert.equal(err.$causes[0]?.constructor, AggregateError);
  });

  test('[common-t590] a MultipleError wrapped by another class keeps its items out of params', () => {
    const err = ServiceError.from(MultipleError.of([new EmailInvalidError()]));
    assert.deepEqual(err.params, {});
    assert.ok(err.$causes[0] instanceof MultipleError);
  });
});

describe('sensitive', () => {
  test('[common-t591] $sensitive is moved out of params', () => {
    const err = new ServiceError('x', { userId: 42, $sensitive: { token: 't' } });
    assert.deepEqual(err.params, { userId: 42 });
    assert.deepEqual(err.sensitive, { token: 't' });
  });

  test('[common-t592] sensitive is an empty object when not given', () => {
    assert.deepEqual(new ServiceError('x').sensitive, {});
  });

  test('[common-t593] sensitive values are not shown by JSON, inspect or spreading', () => {
    const err = DbError.from(Object.assign(new Error('x'), { password: 'p' }), {
      $sensitive: { token: 't' },
    });
    const json = JSON.stringify(err);
    const inspected = inspect(err, { depth: null });
    for (const output of [json, inspected, JSON.stringify(Object.assign({}, err))]) {
      assert.ok(!output.includes("'p'") && !output.includes('"p"'), output);
      assert.ok(!output.includes("'t'") && !output.includes('"t"'), output);
    }
    assert.ok(!Object.keys(err).includes('sensitive'));
  });

  test('[common-t594] explicit params stay visible while the fields of the wrapped error are sensitive', () => {
    const native = Object.assign(new Error('query failed'), {
      connectionString: 'postgres://user:secret@db/orders',
      query: 'select * from orders where email = $1',
    });
    const err = DbError.from(native, { db: 'orders', command: 'select' });
    assert.deepEqual(err.params, {
      db: 'orders',
      command: 'select',
      $status: 503,
      $code: 'DB_UNAVAILABLE',
    });
    assert.deepEqual(Object.keys(err.sensitive), ['connectionString', 'query']);
  });

  test('[common-t595] explicit $sensitive is merged with the fields of the wrapped error', () => {
    const native = Object.assign(new Error('x'), { headers: { authorization: 'a' }, code: 'E1' });
    const err = ServiceError.from(native, { $sensitive: { code: 'E2', params: { token: 't' } } });
    assert.deepEqual(err.sensitive, {
      token: 't',
      code: ['E2', 'E1'],
      headers: { authorization: 'a' },
    });
  });

  test('[common-t596] sensitive values of wrapped BaseErrors are kept', () => {
    const inner = new UserNotFoundError({ userId: 42, $sensitive: { token: 't' } });
    assert.deepEqual(DbError.from(inner).sensitive, { token: 't' });
    assert.deepEqual(DbError.from(DbError.from(inner)).sensitive, { token: 't' });

    const lib = Object.assign(new Error('lib failed', { cause: inner }), { code: 'E_LIB' });
    assert.deepEqual(ServiceError.cast(lib).sensitive, { code: 'E_LIB', token: 't' });
  });

  test('[common-t597] a $sensitive value that is not a plain object is moved under $value', () => {
    assert.deepEqual(new ServiceError({ $sensitive: 'abc' }).sensitive, { $value: 'abc' });
  });

  test('[common-t598] MultipleError.of accepts $sensitive', () => {
    const err = MultipleError.of([new ServiceError('a')], {
      form: 'signup',
      $sensitive: { ip: 'x' },
    });
    assert.deepEqual(err.params, { form: 'signup', $status: 500 });
    assert.deepEqual(err.sensitive, { ip: 'x' });
  });
});

describe('untrusted keys', () => {
  test('[common-t599] a __proto__ key in params stays a field', () => {
    const params = JSON.parse(
      '{"__proto__":{"polluted":1},"params":{"__proto__":{"x":1}}}',
    ) as ErrorParams;
    const err = new BaseError('bad', params);
    assert.equal(Object.getPrototypeOf(err.params), Object.prototype);
    assert.equal((err.params as { polluted?: unknown }).polluted, undefined);
    assert.ok(Object.hasOwn(err.params, '__proto__'));
  });

  test('[common-t600] a __proto__ field of a wrapped error stays a sensitive field', () => {
    const cause = new Error('x');
    Object.defineProperty(cause, '__proto__', { value: { polluted: 1 }, enumerable: true });
    const err = BaseError.from(cause);
    assert.equal((err.sensitive as { polluted?: unknown }).polluted, undefined);
    assert.equal(Object.getPrototypeOf(err.sensitive), Object.prototype);
    assert.ok(Object.hasOwn(err.sensitive, '__proto__'));
  });

  test('[common-t1792] setOwn makes an own field also where a prototype has the key: __proto__, a setter, a frozen value', () => {
    const plain: Record<string, unknown> = {};
    setOwn(plain, 'name', 1);
    setOwn(plain, '__proto__', { polluted: 1 });
    setOwn(plain, 'toString', 2);
    assert.equal(Object.getPrototypeOf(plain), Object.prototype);
    testMatch.same(Object.keys(plain), ['name', '__proto__', 'toString']);
    let calls = 0;
    class Guarded {
      set code(_value: unknown) {
        calls++;
      }
    }
    Object.defineProperty(Guarded.prototype, 'fixed', { value: 'base', writable: false });
    const guarded = new Guarded();
    setOwn(guarded, 'code', 'x');
    setOwn(guarded, 'fixed', 'y');
    setOwn(guarded, 'other', 'z');
    assert.equal(calls, 0);
    testMatch.same(
      Object.getOwnPropertyNames(guarded).map((k) => [k, Reflect.get(guarded, k) as unknown]),
      [
        ['code', 'x'],
        ['fixed', 'y'],
        ['other', 'z'],
      ],
    );
    const bare = Object.create(null) as Record<string, unknown>;
    setOwn(bare, '__proto__', 1);
    assert.ok(Object.hasOwn(bare, '__proto__'));
  });
});

describe('watcher', () => {
  test('[common-t601] a multiple error is heard once, with its items', () => {
    const heard: BaseError[] = [];
    setErrorWatcher((e) => heard.push(e));
    try {
      const multiple = MultipleError.of([new BaseError('a'), new BaseError('b')]);
      const told = heard.filter((e) => e instanceof MultipleError);
      assert.equal(told.length, 1);
      assert.equal(told[0], multiple);
      assert.deepEqual(
        told[0].items.map((i) => i.message),
        ['a', 'b'],
      );
    } finally {
      setErrorWatcher(undefined);
    }
  });

  test('[common-t602] a watcher that throws never replaces the error being made; warned once', async () => {
    const lines = logger.$testCapture();
    setErrorWatcher(() => {
      throw new TypeError('watcher is broken');
    });
    try {
      const made = new UserNotFoundError('missing');
      const cast = DbError.cast(new Error('socket closed'));
      const from = ServiceError.from(made);
      assert.ok(made instanceof UserNotFoundError);
      assert.ok(cast instanceof DbError);
      assert.ok(from instanceof ServiceError);
      await vi.waitFor(() => {
        assert.ok(
          lines.some((l) => l.message === 'an error watcher failed; the error goes on as it is'),
        );
      });
      assert.equal(
        lines.filter((l) => l.message === 'an error watcher failed; the error goes on as it is')
          .length,
        1,
      );
    } finally {
      setErrorWatcher(undefined);
      logger.$testReset();
    }
  });
});

describe('personal data leaving with an error', () => {
  test('[common-t603] the public params are masked as a log line masks them; $ params never leave', () => {
    class ApplicantDto {
      @Field('leyyo.core.Email')
      @Pii()
      email!: string;
      @Field('leyyo.core.PlainText')
      city!: string;
    }
    class SignUpRefusedError extends BaseError {}
    const applicant = parseInput<ApplicantDto>(
      { email: 'noah@mail.example', city: 'Izmir' },
      ApplicantDto,
    );
    const error = new SignUpRefusedError('The sign-up was refused', {
      applicant,
      password: 'hunter2',
      reason: 'closed',
      $status: 409,
    });
    testMatch.same(error.toPublicJSON().params, {
      applicant: { email: 'n***@mail.example', city: 'Izmir' },
      password: '[Redacted]',
      reason: 'closed',
    });
    // The error itself keeps its params for the code that catches it.
    assert.equal((error.params['applicant'] as ApplicantDto).email, 'noah@mail.example');
  });

  test('[common-t1408] no $ param leaves with a refused input, neither the error nor its items', () => {
    class OrderDto {
      @Field('leyyo.core.PlainText')
      code!: string;
      @Field('leyyo.core.Integer')
      quantity!: number;
    }
    let thrown: unknown;
    try {
      parseInput({ code: 7, quantity: 'many' }, OrderDto);
    } catch (e) {
      thrown = e;
    }
    assert.ok(thrown instanceof MultipleError);
    // The status stays on the error for the transport; the wire never carries it.
    assert.equal(thrown.params['$status'], 422);
    const json = thrown.toPublicJSON();
    const keys = [json.params, ...(json.items ?? []).map((i) => i.params)].flatMap((params) =>
      Object.keys(params),
    );
    assert.ok((json.items ?? []).length > 0);
    assert.deepEqual(
      keys.filter((key) => key.startsWith('$')),
      [],
    );
  });

  test('[common-t604] the items of a MultipleError are masked too', () => {
    class LineError extends BaseError {}
    const error = MultipleError.of([new LineError('bad', { token: 'abc123', line: 3 })]);
    testMatch.same(error.toPublicJSON().items?.[0]?.params, { token: '[Redacted]', line: 3 });
  });

  test('[common-t605] an e-mail address and a phone number leave masked without addPiiKeys', () => {
    class ContactRefusedError extends BaseError {}
    const error = new ContactRefusedError('The contact was refused', {
      email: 'ann@mail.example',
      phone: '+905321234567',
      city: 'Izmir',
    });
    testMatch.same(error.toPublicJSON().params, {
      email: 'a***@mail.example',
      phone: '*********4567',
      city: 'Izmir',
    });
    logger.$testReset();
    const lines = logger.$testCapture();
    try {
      logger.error('contact refused', error);
      const logged = JSON.stringify(lines[0]);
      assert.ok(!logged.includes('ann@mail.example'), logged);
      assert.ok(!logged.includes('+905321234567'), logged);
    } finally {
      logger.$testReset();
    }
  });

  test('[common-t606] e-mail addresses and international phone numbers are masked under any key', () => {
    class DeliveryFailedError extends BaseError {}
    const error = new DeliveryFailedError('The delivery failed', {
      to: 'ann@mail.example',
      recipients: ['liam@mail.example', 'shop'],
      mobile: '+44 20 7946 0958',
      offset: '+0300',
      count: '+12',
      packageName: '@leyyo/core',
      note: 'ann at mail',
    });
    testMatch.same(error.toPublicJSON().params, {
      to: 'a***@mail.example',
      recipients: ['l***@mail.example', 'shop'],
      mobile: '************0958',
      offset: '+0300',
      count: '+12',
      packageName: '@leyyo/core',
      note: 'ann at mail',
    });
  });
});

describe('plain objects', () => {
  test('[common-t607] isPlainObject is true only for {} and Object.create(null)', () => {
    class Bike {
      readonly model = 'Corvelli Strada';
    }
    testMatch.same(
      [{}, Object.create(null), { a: 1 }, [], new Bike(), new Map(), new Date(0), null, 'x', 1].map(
        (v) => isPlainObject(v),
      ),
      [true, true, true, false, false, false, false, false, false, false],
    );
  });
});

describe('the status of a wrapped error', () => {
  test('[common-t608] a class of its own never takes the status, group or code of the error it wraps', () => {
    const inner = UserNotFoundError.cast(new Error('inner'), { id: '42' });
    const outer = ServiceError.from(inner);
    assert.equal(outer.params['$status'], undefined);
    assert.equal(outer.params['$code'], undefined);
    assert.equal(outer.params['id'], undefined);
    const db = DbError.from(inner);
    assert.equal(db.params['$status'], 503);
    assert.equal(db.params['$code'], 'DB_UNAVAILABLE');
  });

  test('[common-t609] the plain BaseError keeps the status of an error a library wrapped', () => {
    const inner = new UserNotFoundError('missing');
    const library = new Error('library failed', { cause: inner });
    assert.equal(BaseError.cast(library).params['$status'], 404);
  });

  test('[common-t610] the data of a wrapped call never reaches the answer; the log line writes it on the cause', () => {
    class CallFailedError extends BaseError {
      static override readonly defParams: ErrorParams = { $status: 402 };
    }
    const call = new BaseError('request failed', {
      method: 'POST',
      url: 'https://api.provider.example/v1/charges',
      status: 402,
      token: 'abc123',
    });
    const error = CallFailedError.from(call, 'The card was declined', {
      reason: 'insufficient-funds',
    });
    testMatch.same(error.toPublicJSON().params, { reason: 'insufficient-funds' });
    logger.$testReset();
    const lines = logger.$testCapture();
    try {
      logger.error('payment failed', error);
      testMatch.same(lines[0]?.error?.causes?.[0]?.params, {
        method: 'POST',
        url: 'https://api.provider.example/v1/charges',
        status: 402,
        token: '[Redacted]',
      });
    } finally {
      logger.$testReset();
    }
  });
});

describe('the wire types', () => {
  test('[common-t1794] @leyyo/core/wire gives the error answer as types only, importing nothing of Node.js or core', () => {
    const answer: ErrorResponse = {
      name: 'leyyo.core.ValidationError',
      message: 'Invalid',
      params: { field: 'name' },
      status: 422,
      time: 0,
    };
    assert.equal(answer.params['field'], 'name');
    const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
    const imports = (text: string): string[] =>
      [...text.matchAll(/^(?:import|export)[^;]*? from '([^']+)'/gm)].map((m) => m[1] ?? '');
    testMatch.same(imports(read('../src/wire.ts')), [
      './errors/types.ts',
      './asl/language-code.ts',
    ]);
    testMatch.same(imports(read('../src/errors/types.ts')), []);
  });

  test('[common-t1857] @leyyo/core/wire gives the language codes as a list a browser can load', async () => {
    const wire = await import('@leyyo/core/wire');
    const core = await import('@leyyo/core');
    testMatch.same([...wire.LanguageCodeItems], [...core.LanguageCodeItems]);
    assert.ok(wire.LanguageCodeItems.includes('tr'));
    const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
    assert.equal(
      /^(?:import|export)[^;]*? from /m.test(read('../src/asl/language-code.ts')),
      false,
    );
  });
});
