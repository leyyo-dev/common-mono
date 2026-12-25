import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  compileHandler,
  Container,
  defineCheck,
  defineEndpoint,
  defineHost,
  developerWarnings,
  Field,
  fieldGuard,
  ForbiddenError,
  HandlerContext,
  logger,
  Output,
  permissionCheck,
  transform,
  type CheckCallback,
} from '@leyyo/core';
import { testMatch } from '@leyyo/core/testing';

const hostDef = defineHost({ fqn: 'check-answer.Host', context: 'http' });
const Host = hostDef.factory(() => hostDef.decorate());
const callDef = defineEndpoint({ fqn: 'check-answer.Call', context: 'http' });
const Call = callDef.factory(() => callDef.decorate());
const guardDef = defineCheck({
  fqn: 'check-answer.Guard',
  contexts: ['http'],
  tags: ['security'],
  failure: ForbiddenError,
  callback: () => true,
});
const Guard = guardDef.factory(() => guardDef.decorate());

@Host()
@Guard()
class OrderHost {
  @Call()
  @Output('string')
  list(): string {
    return 'list';
  }
}

class Payslip {
  @Field('string')
  name = 'Ada';
  @Field('number')
  salary = 100;
}

@Host()
class PayslipHost {
  @Call()
  @Output(Payslip)
  read(): Payslip {
    return new Payslip();
  }
}

/** Answers what a check written without types may: anything. */
function answering(answer: () => unknown): void {
  guardDef.$testSetCallback(answer as CheckCallback<undefined>);
}

function call(): Promise<{ readonly ok: boolean }> {
  return compileHandler(OrderHost, 'list', {
    container: new Container({ classes: [OrderHost] }),
  }).invoke(undefined);
}

afterEach(() => {
  guardDef.$testSetCallback(() => true);
  developerWarnings.$testReset();
  permissionCheck.$testReset();
  fieldGuard.$testReset();
});

describe('the answer of a check', () => {
  test('[common-t2180] only true passes: a truthy value that is no boolean refuses the call', async () => {
    const user = { name: 'Ada' };
    // A thenable that is no Promise of this realm (a query builder) is awaited too.
    const thenable = (value: unknown): unknown => ({
      then: (done: (v: unknown) => void) => {
        done(value);
      },
    });
    const refused: readonly (() => unknown)[] = [
      () => user,
      () => 'yes',
      () => 1,
      () => [],
      () => ({ allowed: false }),
      () => Promise.resolve(user),
      () => thenable(false),
      () => thenable(user),
      () => () => false,
      () => undefined,
      () => false,
      () => Promise.resolve(false),
    ];
    for (const answer of refused) {
      answering(answer);
      testMatch.like(
        await call(),
        { ok: false, error: { name: 'ForbiddenError' } },
        String(answer),
      );
    }
    for (const answer of [() => true, () => Promise.resolve(true), () => thenable(true)]) {
      answering(answer);
      testMatch.like(await call(), { ok: true, body: 'list' }, String(answer));
    }
  });

  test('[common-t2181] the log tells the developer why such a check refuses, once and without the value', async () => {
    const lines = logger.$testCapture();
    answering(() => ({ name: 'Ada', secret: 'n0t-in-the-log' }));
    await call();
    await call();
    const warned = lines.filter((l) => JSON.stringify(l).includes('leyyo.core.check.answer'));
    assert.equal(warned.length, 1);
    const text = JSON.stringify(warned);
    assert.match(text, /check-answer\.Guard/);
    assert.doesNotMatch(text, /n0t-in-the-log/);
    // A plain no is an answer, no mistake.
    developerWarnings.$testReset();
    lines.length = 0;
    answering(() => false);
    await call();
    assert.equal(
      lines.filter((l) => JSON.stringify(l).includes('leyyo.core.check.answer')).length,
      0,
    );
  });

  test('[common-t2182] invoke in an if answers a boolean, so a truthy value does not pass there either', async () => {
    const ctx = new HandlerContext({
      context: 'http',
      host: OrderHost,
      member: 'list',
      raw: undefined,
    });
    answering(() => ({ allowed: false }));
    assert.equal(await guardDef.invoke(ctx, undefined), false);
    answering(() => true);
    assert.equal(await guardDef.invoke(ctx, undefined), true);
  });
});

describe('the answers of the security hooks', () => {
  test('[common-t2183] a permission hook allows with true only; undefined still leaves it to the fallback', () => {
    let answer: unknown = 'no';
    permissionCheck.use(() => answer as boolean);
    assert.equal(permissionCheck.has('order:edit'), false);
    answer = Promise.resolve(false);
    assert.equal(permissionCheck.has('order:edit'), false);
    answer = undefined;
    assert.equal(permissionCheck.has('order:edit'), true);
    assert.equal(permissionCheck.has('order:edit', undefined, { fallback: false }), false);
    answer = true;
    assert.equal(permissionCheck.has('order:edit'), true);
  });

  test('[common-t2184] a field is sent only when the field guard answers true', async () => {
    for (const answer of [undefined, 'yes', 0]) {
      fieldGuard.$testReset();
      fieldGuard.use({
        viewerOf: () => (field) => (field === 'name' ? true : (answer as unknown as boolean)),
        mayHide: () => true,
      });
      testMatch.same(transform(new Payslip(), 'response'), { name: 'Ada' });
      const plan = compileHandler(PayslipHost, 'read', {
        container: new Container({ classes: [PayslipHost] }),
      });
      testMatch.like(await plan.invoke(undefined), { ok: true, body: { name: 'Ada' } });
    }
  });
});
