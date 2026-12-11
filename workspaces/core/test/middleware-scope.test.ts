import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  compileHandler,
  Container,
  defineEndpoint,
  defineEnricher,
  defineHost,
  defineInterceptor,
  PipelineSettings,
  registry,
  ROUTE_ONLY_TAG,
  testResets,
  Timeout,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

afterEach(async () => {
  await testResets.$testRun();
});

const hostDef = defineHost({ fqn: 'scope-test.Host', context: 'http' });
const Host = hostDef.factory(() => hostDef.decorate());
const callDef = defineEndpoint({ fqn: 'scope-test.Call', context: 'http' });
const Call = callDef.factory(() => callDef.decorate());

const seen: string[] = [];

const nearDef = defineInterceptor<number>({
  fqn: 'scope-test.Near',
  contexts: ['http'],
  scope: 'nearest',
});
const Near = nearDef.factory((ms: number) => nearDef.decorate(ms));
nearDef.setCallback(async (_ctx, ms, call, use) => {
  seen.push(`${use.level} ${String(ms)}`);
  return call();
});

const addDef = defineInterceptor<number>({ fqn: 'scope-test.Add', contexts: ['http'] });
const Add = addDef.factory((ms: number) => addDef.decorate(ms));
addDef.setCallback(async (_ctx, _ms, call) => call());

const routeOnlyDef = defineInterceptor<string>({
  fqn: 'scope-test.RouteOnly',
  contexts: ['http'],
  tags: [ROUTE_ONLY_TAG],
});
routeOnlyDef.setCallback(async (_ctx, _to, call) => call());

const methodOnlyDef = defineEnricher({
  fqn: 'scope-test.MethodOnly',
  contexts: ['http'],
  targets: ['method'],
});
methodOnlyDef.setCallback(() => undefined);

@Host()
@Near(5_000)
@Add(5_000)
class ReportHost {
  @Call()
  list(): string {
    return 'list';
  }

  @Call()
  @Near(60_000)
  @Add(60_000)
  export(): string {
    return 'export';
  }
}

@Host()
class PlainHost {
  @Call()
  run(): string {
    return 'run';
  }
}

@Host()
@Near(1_000)
class ParentHost {
  @Call()
  run(): string {
    return 'run';
  }
}

@Host()
@Near(2_000)
class ChildHost extends ParentHost {}

function plan(cls: abstract new () => unknown, member: string, settings: PipelineSettings) {
  return compileHandler(cls, member, {
    container: new Container({ classes: [cls] }),
    pipeline: settings,
  });
}

function levels(cls: abstract new () => unknown, member: string, settings: PipelineSettings) {
  return plan(cls, member, settings).middleware.map(
    (m) => `${m.def.fqn.split('.').pop() ?? ''} ${m.scope}`,
  );
}

describe('the scope of a middleware', () => {
  test('[common-t1834] scope nearest: the method replaces the class and the app, the class the app; add keeps every level', async () => {
    const settings = (): PipelineSettings =>
      new PipelineSettings().use(nearDef, 1_000).use(addDef, 1_000);
    testMatch.same(levels(ReportHost, 'export', settings()), [
      'Add app',
      'Add class',
      'Near method',
      'Add method',
    ]);
    testMatch.same(levels(ReportHost, 'list', settings()), ['Add app', 'Near class', 'Add class']);
    testMatch.same(levels(PlainHost, 'run', settings()), ['Near app', 'Add app']);
    seen.length = 0;
    await plan(ReportHost, 'export', settings()).invoke(undefined);
    testMatch.same(seen, ['method 60000']);
  });

  test('[common-t1835] scope nearest: a subclass replaces its parent, and @Timeout is nearest', () => {
    testMatch.same(levels(ChildHost, 'run', new PipelineSettings()), ['Near class']);
    const timeoutDef = registry.get(Timeout);
    assert.equal(timeoutDef.scope, 'nearest');
    @Host()
    class SlowHost {
      @Call()
      @Timeout(60_000)
      report(): string {
        return 'report';
      }
    }
    const timeouts = plan(
      SlowHost,
      'report',
      new PipelineSettings().use(timeoutDef, 5_000),
    ).middleware;
    testMatch.like(timeouts, [{ scope: 'method', options: 60_000 }]);
    assert.equal(timeouts.length, 1);
  });

  test('[common-t1836] pipeline.use refuses a route-only middleware and one put only on methods', () => {
    assert.equal(routeOnlyDef.isRouteOnly, true);
    assert.equal(methodOnlyDef.isRouteOnly, true);
    assert.equal(nearDef.isRouteOnly, false);
    assert.equal(
      testTool.codeOf(() => new PipelineSettings().use(routeOnlyDef, '/x')),
      'leyyo.core.middleware.route-only',
    );
    assert.equal(
      testTool.codeOf(() => new PipelineSettings().use(methodOnlyDef)),
      'leyyo.core.middleware.route-only',
    );
    assert.equal(new PipelineSettings().use(registry.get(Timeout), 5_000).middleware.length, 1);
  });
});
