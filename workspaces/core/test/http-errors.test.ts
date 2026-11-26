import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import {
  BaseError,
  ConflictError,
  ContentTooLargeError,
  ErrorDef,
  errorPool,
  ForbiddenError,
  HTTP_ERROR_CLASSES,
  HttpError,
  httpErrorRegistry,
  LockedError,
  NotFoundError,
  RuleViolationError,
  ServiceUnavailableError,
  UnauthorizedError,
  UnprocessableContentError,
  defineNamespace,
} from '@leyyo/core';

/** The FQN prefix of the errors of this test file. */
const FQN = defineNamespace('test.http');

describe('HTTP errors', () => {
  test('[common-t705] one class per status, with its code, message and status', () => {
    const error = new NotFoundError({ entity: 'order', id: 7 });
    assert.ok(error instanceof HttpError);
    assert.ok(error instanceof BaseError);
    assert.equal(error.message, 'Not Found');
    testMatch.like(error.params, { $status: 404, entity: 'order' });
    assert.equal(error.params['$code'], undefined);
    assert.equal('code' in error, false);
    assert.equal(new ContentTooLargeError().params['$status'], 413);
    assert.equal(new UnprocessableContentError().params['$status'], 422);
    for (const [status, cls] of HTTP_ERROR_CLASSES) {
      assert.equal(new cls().params['$status'], status);
    }
  });

  test('[common-t706] the registry finds the class of a status; others have none', () => {
    assert.equal(httpErrorRegistry.find(409), ConflictError);
    assert.equal(httpErrorRegistry.find(418), undefined);
    assert.equal(httpErrorRegistry.find(200), undefined);
    const ErrorClass = httpErrorRegistry.find(599) ?? HttpError;
    assert.equal(new ErrorClass().params['$status'], undefined);
  });

  test('[common-t707] security and connection statuses carry their group', () => {
    assert.equal(new UnauthorizedError().group, 'security');
    assert.equal(new ForbiddenError().group, 'security');
    assert.equal(new ServiceUnavailableError().group, 'connection');
    assert.equal(new UnprocessableContentError().group, 'validation');
  });

  test('[common-t708] a subclass inherits the status; it is found by its FQN or name, never a code', () => {
    @ErrorDef(FQN, { message: 'Order {{orderId}} is locked' })
    class OrderLockedError extends LockedError {}
    const error = new OrderLockedError({ orderId: 3 });
    assert.ok(error instanceof LockedError);
    assert.equal(error.params['$status'], 423);
    assert.equal(error.message, 'Order 3 is locked');
    assert.equal(errorPool.find('test.http.OrderLockedError'), OrderLockedError);
    assert.equal(errorPool.find('leyyo.core.LockedError'), LockedError);
  });

  test('[common-t709] the core errors with a status extend the matching class', () => {
    assert.ok(new RuleViolationError({ path: '$.name' }) instanceof UnprocessableContentError);
    assert.equal(new RuleViolationError({ path: '$.name' }).params['$code'], undefined);
  });
});
