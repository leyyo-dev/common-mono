import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  compileHandler,
  Container,
  defineCheck,
  defineEndpoint,
  defineHost,
  ForbiddenError,
  Lifecycle,
  logger,
  PipelineSettings,
  RawOutput,
  registry,
  Registry,
  Skip,
  testResets,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

afterEach(async () => {
  await testResets.$testRun();
});

const hostDef = defineHost({ fqn: 'opener-test.Host', context: 'http' });
const Host = hostDef.factory(() => hostDef.decorate());
const callDef = defineEndpoint({ fqn: 'opener-test.Call', context: 'http' });
const Call = callDef.factory(() => callDef.decorate());

// What `@Public` of a security package is to the handler compiler.
const openDef = registry.define({
  fqn: 'opener-test.Open',
  targets: ['class', 'method'],
  tags: ['opens-security'],
});
const Open = openDef.factory(() => openDef.decorate());

/** Whether the "signature" of the calls is right; the self-securing rule refuses when it is not. */
let isSigned = false;
// What `@Signed` of a server or `@VerifyWebhook` of a webhook package is: it checks the sender.
const signedDef = defineCheck({
  fqn: 'opener-test.Signed',
  contexts: ['http'],
  tags: ['security', 'secures-itself'],
  failure: ForbiddenError,
});
const Signed = signedDef.factory(() => signedDef.decorate());
signedDef.setCallback(() => isSigned);

/** Whether the calls carry a user; the ordinary security rule refuses when they do not. */
let hasUser = false;
// What `@Authenticate` of a security package is: it asks for a caller.
const userDef = defineCheck({
  fqn: 'opener-test.User',
  contexts: ['http'],
  tags: ['security'],
  failure: ForbiddenError,
});
const User = userDef.factory(() => userDef.decorate());
userDef.setCallback(() => hasUser);

function plan(cls: abstract new () => unknown, member: string, settings = new PipelineSettings()) {
  return compileHandler(cls, member, {
    container: new Container({ classes: [cls] }),
    pipeline: settings,
  });
}

/** The rules of a compiled handler, as `level fqn`. */
function rulesOf(handler: ReturnType<typeof plan>): string[] {
  return handler.middleware.map((m) => `${m.scope} ${m.def.fqn}`);
}

async function countSecurityNone(): Promise<number> {
  const lines = logger.$testCapture();
  const lifecycle = new Lifecycle({ container: new Container(), registry: new Registry() });
  await lifecycle.start();
  await lifecycle.stop();
  return lines.filter((l) => l.error?.code === 'leyyo.core.security.none').length;
}

describe('an opener (@Public) and a rule that secures its route by itself', () => {
  afterEach(() => {
    isSigned = false;
    hasUser = false;
  });

  test('[common-t2105] a self-securing rule of the class stays on a method that an opener opens: an unsigned call is refused, a signed one passes without a user', async () => {
    @Host()
    @Signed()
    @User()
    class SurveyHost {
      @Call()
      @RawOutput()
      @Open()
      intro(): string {
        return 'intro';
      }
    }
    const intro = plan(SurveyHost, 'intro');
    // The rule that asks for a caller goes, the one that checks the sender stays.
    testMatch.same(rulesOf(intro), ['class opener-test.Signed']);
    testMatch.like(await intro.invoke(undefined), { ok: false, status: 403 });
    isSigned = true;
    testMatch.like(await intro.invoke(undefined), { ok: true, body: 'intro' });
  });

  test('[common-t2106] a self-securing rule of the whole application stays under an opener of a method and of a class', async () => {
    const settings = (): PipelineSettings => new PipelineSettings().use(signedDef).use(userDef);
    @Host()
    class LinkHost {
      @Call()
      @RawOutput()
      @Open()
      follow(): string {
        return 'followed';
      }
    }
    @Host()
    @Open()
    class OpenHost {
      @Call()
      @RawOutput()
      read(): string {
        return 'read';
      }
    }
    const follow = plan(LinkHost, 'follow', settings());
    testMatch.same(rulesOf(follow), ['app opener-test.Signed']);
    testMatch.like(await follow.invoke(undefined), { ok: false, status: 403 });
    const read = plan(OpenHost, 'read', settings());
    testMatch.same(rulesOf(read), ['app opener-test.Signed']);
    testMatch.like(await read.invoke(undefined), { ok: false, status: 403 });
    isSigned = true;
    testMatch.like(await follow.invoke(undefined), { ok: true, body: 'followed' });
    testMatch.like(await read.invoke(undefined), { ok: true, body: 'read' });
  });

  test("[common-t2107] a self-securing rule on the method itself stays beside the opener, as before: the application's and the class's caller rules go", async () => {
    @Host()
    @User()
    class ReminderHost {
      @Call()
      @RawOutput()
      @Open()
      @Signed()
      unsubscribe(): string {
        return 'done';
      }
    }
    const unsubscribe = plan(ReminderHost, 'unsubscribe', new PipelineSettings().use(userDef));
    testMatch.same(rulesOf(unsubscribe), ['method opener-test.Signed']);
    testMatch.like(await unsubscribe.invoke(undefined), { ok: false, status: 403 });
    isSigned = true;
    testMatch.like(await unsubscribe.invoke(undefined), { ok: true, body: 'done' });
  });

  test("[common-t2108] a rule that asks for a caller is still dropped by an opener: the class's and the application's on a method, only the application's on a class", async () => {
    const settings = (): PipelineSettings => new PipelineSettings().use(userDef);
    @Host()
    @User()
    class OrderHost {
      @Call()
      @RawOutput()
      list(): string {
        return 'orders';
      }

      @Call()
      @RawOutput()
      @Open()
      ping(): string {
        return 'pong';
      }
    }
    @Host()
    @Open()
    @User()
    class MixedHost {
      @Call()
      @RawOutput()
      run(): string {
        return 'run';
      }
    }
    testMatch.same(rulesOf(plan(OrderHost, 'list', settings())), [
      'app opener-test.User',
      'class opener-test.User',
    ]);
    const ping = plan(OrderHost, 'ping', settings());
    testMatch.same(rulesOf(ping), []);
    testMatch.like(await ping.invoke(undefined), { ok: true, body: 'pong' });
    // An opener on the class drops the levels above it, never its own level.
    const run = plan(MixedHost, 'run', settings());
    testMatch.same(rulesOf(run), ['class opener-test.User']);
    testMatch.like(await run.invoke(undefined), { ok: false, status: 403 });
  });

  test('[common-t2109] the routes a security layer would guard are counted as before: an opened route with a kept self-securing rule is none, a route with a caller rule is one', async () => {
    @Host()
    @Signed()
    class HookHost {
      @Call()
      @RawOutput()
      @Open()
      status(): string {
        return 'up';
      }

      @Call()
      @RawOutput()
      receive(): string {
        return 'ok';
      }
    }
    @Host()
    @User()
    class AccountHost {
      @Call()
      @RawOutput()
      @Open()
      ping(): string {
        return 'pong';
      }

      @Call()
      @RawOutput()
      get(): string {
        return 'account';
      }
    }
    plan(HookHost, 'status');
    plan(HookHost, 'receive');
    plan(AccountHost, 'ping');
    assert.equal(await countSecurityNone(), 0);
    plan(AccountHost, 'get');
    assert.equal(await countSecurityNone(), 1);
  });

  test('[common-t2110] a self-securing rule cannot be skipped either, and the fix names the two placements instead of an opener', () => {
    @Host()
    @Signed()
    class ReportHost {
      @Call()
      @RawOutput()
      @Skip(Signed)
      @Open()
      intro(): string {
        return 'intro';
      }
    }
    const error = testTool.errorOf(() => plan(ReportHost, 'intro'));
    testMatch.like(error, {
      code: 'leyyo.core.middleware.skip-security',
      params: { middleware: 'opener-test.Signed', target: 'ReportHost.intro' },
    });
    const fix = String((error as { params: { fix: unknown } }).params.fix);
    assert.match(fix, /another class/);
    assert.match(fix, /on each route/);
    assert.doesNotMatch(fix, /mark the route/);
  });
});
