import { afterEach, describe, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  BadGatewayError,
  BaseError,
  MultipleError,
  NotFoundError,
  toErrorResult,
  type ErrorParams,
  type ErrorResponse,
} from '@leyyo/core';
import { testMatch } from '@leyyo/core/testing';

class TypeMismatchError extends BaseError {
  static override readonly defParams: ErrorParams = { $status: 400 };
}
class InputInvalidError extends MultipleError {}

/** A peer's answer that does not fit the DTO, as the HTTP client of a remote wraps it. */
function bodyError(): BadGatewayError {
  const fields = InputInvalidError.of(
    [new TypeMismatchError('Expected leyyo.core.Integer at $.quantity, got undefined')],
    'Input is not valid',
  );
  return BadGatewayError.from(fields, 'GET /stock/gravel-one answered a body that cannot be read');
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the chain of a hidden error (nvl-1020)', () => {
  test('[common-t2249] only in development does the answer of a hidden error carry its chain; a shown one and other environments never do', () => {
    vi.stubEnv('DEPLOY_ENV', 'development');
    const body = toErrorResult(bodyError()).body as ErrorResponse;
    testMatch.like(body, {
      name: 'leyyo.core.InternalError',
      message: 'Internal error',
      status: 502,
    });
    testMatch.same(body.chain, [
      {
        name: 'leyyo.core.BadGatewayError',
        message: 'GET /stock/gravel-one answered a body that cannot be read',
      },
      {
        name: 'InputInvalidError',
        message: 'Input is not valid',
        items: [
          {
            name: 'TypeMismatchError',
            message: 'Expected leyyo.core.Integer at $.quantity, got undefined',
          },
        ],
      },
    ]);
    const shown = toErrorResult(new NotFoundError('no bike')).body as ErrorResponse;
    assert.equal(shown.chain, undefined);
    for (const environment of ['production', 'staging', 'test']) {
      vi.stubEnv('DEPLOY_ENV', environment);
      assert.equal(
        (toErrorResult(bodyError()).body as ErrorResponse).chain,
        undefined,
        environment,
      );
    }
  });
});
