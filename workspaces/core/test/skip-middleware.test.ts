import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  compileHandler,
  Container,
  defineCheck,
  defineEndpoint,
  defineHost,
  defineInterceptor,
  ForbiddenError,
  PipelineSettings,
  Skip,
  testResets,
  type MiddlewareUse,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

afterEach(async () => {
  await testResets.$testRun();
});

const hostDef = defineHost({ fqn: 'skip-test.Host', context: 'http' });
const Host = hostDef.factory(() => hostDef.decorate());
const callDef = defineEndpoint({ fqn: 'skip-test.Call', context: 'http' });
const Call = callDef.factory(() => callDef.decorate());

const seen: string[] = [];
const uses: MiddlewareUse[] = [];

const limitDef = defineInterceptor<{ ms: number; per?: string }>({
  fqn: 'skip-test.Limit',
  contexts: ['http'],
  repeat: 'multiple',
});
const Limit = limitDef.factory((ms: number, per?: string) =>
  limitDef.decorate(per === undefined ? { ms } : { ms, per }),
);
limitDef.setCallback(async (_ctx, options, call, use) => {
  seen.push(`${use.level} ${String(options.ms)}`);
  uses.push(use);
  return call();
});

const guardDef = defineCheck({
  fqn: 'skip-test.Guard',
  contexts: ['http'],
  tags: ['security'],
  failure: ForbiddenError,
});
const Guard = guardDef.factory(() => guardDef.decorate());
guardDef.setCallback(() => true);

@Host()
@Limit(5_000)
class ReportHost {
  @Call()
  list(): string {
    return 'list';
  }

  @Call()
  @Skip(Limit)
  @Limit(60_000)
  export(): string {
    return 'export';
  }
}

@Host()
@Skip(Limit)
class OwnHost {
  @Call()
  run(): string {
    return 'run';
  }
}

function plan(cls: abstract new () => unknown, member: string, settings: PipelineSettings) {
  return compileHandler(cls, member, {
    container: new Container({ classes: [cls] }),
    pipeline: settings,
  });
}

describe('@Skip and the level of a middleware use', () => {
  test('[common-t1806] @Skip leaves the uses of the levels above out; the levels add up without it', async () => {
    const settings = (): PipelineSettings => new PipelineSettings().use(limitDef, { ms: 1_000 });
    const list = plan(ReportHost, 'list', settings());
    testMatch.same(
      list.middleware.map((m) => m.scope),
      ['app', 'class'],
    );
    const exported = plan(ReportHost, 'export', settings());
    testMatch.same(
      exported.middleware.map((m) => m.scope),
      ['method'],
    );
    seen.length = 0;
    uses.length = 0;
    await exported.invoke(undefined);
    testMatch.same(seen, ['method 60000']);
    testMatch.like(uses, [{ level: 'method', target: { cls: ReportHost, member: 'export' } }]);
    // On a class: the app's uses are left out of its handlers.
    testMatch.same(
      plan(OwnHost, 'run', settings()).middleware.map((m) => m.scope),
      [],
    );
  });

  test('[common-t1807] security middleware cannot be skipped', () => {
    @Host()
    @Guard()
    class GuardedHost {
      @Call()
      @Skip(Guard)
      open(): string {
        return 'open';
      }
    }
    assert.equal(
      testTool.codeOf(() => plan(GuardedHost, 'open', new PipelineSettings())),
      'leyyo.core.middleware.skip-security',
    );
  });

  test('[common-t1808] a use reaches no wider than its level', () => {
    @Host()
    class WideHost {
      @Call()
      @Limit(10, 'controller')
      one(): string {
        return 'one';
      }

      @Call()
      @Limit(10, 'endpoint')
      two(): string {
        return 'two';
      }
    }
    assert.equal(
      testTool.codeOf(() => plan(WideHost, 'one', new PipelineSettings())),
      'leyyo.core.middleware.per-too-wide',
    );
    assert.equal(plan(WideHost, 'two', new PipelineSettings()).middleware.length, 1);
    // On the app, any.
    assert.equal(
      plan(WideHost, 'two', new PipelineSettings().use(limitDef, { ms: 1, per: 'app' })).middleware
        .length,
      2,
    );
  });
});
