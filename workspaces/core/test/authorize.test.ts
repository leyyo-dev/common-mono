import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  compileHandler,
  Container,
  defineCheck,
  defineEndpoint,
  defineHost,
  ForbiddenError,
  PipelineSettings,
  testResets,
  token,
} from '@leyyo/core';
import { testMatch } from '@leyyo/core/testing';

afterEach(async () => {
  await testResets.$testRun();
});

const hostDef = defineHost({ fqn: 'authorize-test.Host', context: 'http' });
const Host = hostDef.factory(() => hostDef.decorate());
const callDef = defineEndpoint({ fqn: 'authorize-test.Call', context: 'http' });
const Call = callDef.factory(() => callDef.decorate());

const PASS = token<boolean>('authorize-test.Pass');
const seen: string[] = [];

const guardDef = defineCheck({
  fqn: 'authorize-test.Guard',
  contexts: ['http'],
  tags: ['security'],
  failure: ForbiddenError,
});
const Guard = guardDef.factory(() => guardDef.decorate());
guardDef.setCallback((ctx) => {
  seen.push('guard');
  return ctx.find(PASS) === true;
});

const quotaDef = defineCheck({
  fqn: 'authorize-test.Quota',
  contexts: ['http'],
  failure: ForbiddenError,
});
const Quota = quotaDef.factory(() => quotaDef.decorate());
quotaDef.setCallback(() => {
  seen.push('quota');
  return true;
});

@Host()
class GateHost {
  @Call()
  @Quota()
  @Guard()
  open(): string {
    seen.push('handler');
    return 'open';
  }
}

describe('HandlerPlan.authorize', () => {
  test('[common-t1979] runs only the security checks, never the other checks or the handler', async () => {
    const plan = compileHandler(GateHost, 'open', {
      container: new Container({ classes: [GateHost] }),
      pipeline: new PipelineSettings(),
    });
    seen.length = 0;
    assert.equal(
      await plan.authorize((ctx) => {
        ctx.setLocal(PASS, true);
      }),
      undefined,
    );
    testMatch.same(seen, ['guard']);
    const refused = await plan.authorize();
    assert.ok(refused !== undefined);
    assert.equal(refused.status, 403);
    assert.ok(refused.error instanceof ForbiddenError);
    testMatch.same(seen, ['guard', 'guard']);
  });
});
