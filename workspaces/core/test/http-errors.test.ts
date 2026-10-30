import { describe, expect, it } from 'vitest';
import {
  BaseError,
  ConflictError,
  ContentTooLargeError,
  ErrorDef,
  errorPool,
  FieldAccessDeniedError,
  ForbiddenError,
  HTTP_ERROR_CLASSES,
  HttpError,
  httpErrorRegistry,
  LockedError,
  NotFoundError,
  PolicyDeniedError,
  RuleViolationError,
  ServiceUnavailableError,
  UnauthorizedError,
  UnprocessableContentError,
} from '@leyyo/core';

describe('[23.1] HTTP errors', () => {
  it('[23.1.1] one class per status, with its code, message and status', () => {
    const error = new NotFoundError({ entity: 'order', id: 7 });
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toBeInstanceOf(BaseError);
    expect(error.message).toBe('Not Found');
    expect(error.params).toMatchObject({ $status: 404, entity: 'order' });
    expect(error.params['$code']).toBeUndefined();
    expect(error.code).toBe('NotFoundError');
    expect(new ContentTooLargeError().params['$status']).toBe(413);
    expect(new UnprocessableContentError().params['$status']).toBe(422);
    for (const [status, cls] of HTTP_ERROR_CLASSES) {
      expect(new cls().params['$status']).toBe(status);
    }
  });

  it('[23.1.2] the registry finds the class of a status; others have none', () => {
    expect(httpErrorRegistry.find(409)).toBe(ConflictError);
    expect(httpErrorRegistry.find(418)).toBeUndefined();
    expect(httpErrorRegistry.find(200)).toBeUndefined();
    const ErrorClass = httpErrorRegistry.find(599) ?? HttpError;
    expect(new ErrorClass().params['$status']).toBeUndefined();
  });

  it('[23.1.3] security and connection statuses carry their group', () => {
    expect(new UnauthorizedError().group).toBe('security');
    expect(new ForbiddenError().group).toBe('security');
    expect(new ServiceUnavailableError().group).toBe('connection');
    expect(new UnprocessableContentError().group).toBe('validation');
  });

  it('[23.1.4] a subclass inherits the status; it is found by its FQN or name, never a code', () => {
    @ErrorDef({ fqn: 'test.http.OrderLockedError', message: 'Order {{orderId}} is locked' })
    class OrderLockedError extends LockedError {}
    const error = new OrderLockedError({ orderId: 3 });
    expect(error).toBeInstanceOf(LockedError);
    expect(error.params['$status']).toBe(423);
    expect(error.message).toBe('Order 3 is locked');
    expect(errorPool.find('test.http.OrderLockedError')).toBe(OrderLockedError);
    expect(errorPool.find('leyyo.core.LockedError')).toBe(LockedError);
  });

  it('[23.1.5] the core errors with a status extend the matching class', () => {
    expect(new PolicyDeniedError({ action: 'read' })).toBeInstanceOf(ForbiddenError);
    expect(new FieldAccessDeniedError({ fields: 'name' })).toBeInstanceOf(ForbiddenError);
    expect(new RuleViolationError({ path: '$.name' })).toBeInstanceOf(UnprocessableContentError);
    expect(new PolicyDeniedError({ action: 'read' }).params['$code']).toBe(
      'leyyo.core.policy.denied',
    );
  });
});
