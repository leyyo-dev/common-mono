import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { asl } from '@leyyo/core';
import { httpAnswerHeaders } from '@leyyo/common-http';

describe('answer headers', () => {
  test('[common-t2230] a package writes into the bag the transport opened, and the last value of a name wins', () => {
    asl.run('graphql', () => {
      assert.equal(httpAnswerHeaders.isOpen, false);
      httpAnswerHeaders.open();
      assert.equal(httpAnswerHeaders.isOpen, true);
      assert.equal(httpAnswerHeaders.set('RateLimit', '"app";a=4;w=10'), true);
      assert.equal(httpAnswerHeaders.set('RateLimit', '"app";a=3;w=10'), true);
      assert.equal(httpAnswerHeaders.set('RateLimit-Policy', '"app";q=5;w=10'), true);
      assert.deepEqual(httpAnswerHeaders.read(), {
        RateLimit: '"app";a=3;w=10',
        'RateLimit-Policy': '"app";q=5;w=10',
      });
    });
  });

  test('[common-t2231] without an open bag nothing is written, also outside a call', () => {
    asl.run('http', () => {
      assert.equal(httpAnswerHeaders.set('RateLimit', '"app";a=4;w=10'), false);
      assert.deepEqual(httpAnswerHeaders.read(), {});
    });
    assert.equal(httpAnswerHeaders.set('RateLimit', 'x'), false);
    httpAnswerHeaders.open();
    assert.deepEqual(httpAnswerHeaders.read(), {});
  });

  test('[common-t2232] a second open keeps what the first bag holds, and a call never sees the bag of another', async () => {
    await Promise.all(
      ['a', 'b'].map((name) =>
        asl.run('graphql', async () => {
          httpAnswerHeaders.open();
          httpAnswerHeaders.set('X-Name', name);
          await Promise.resolve();
          httpAnswerHeaders.open();
          assert.deepEqual(httpAnswerHeaders.read(), { 'X-Name': name });
        }),
      ),
    );
  });
});
