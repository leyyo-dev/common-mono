import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  developerWarnings,
  logger,
  asl,
  BaseError,
  callLanguage,
  ConflictError,
  DeveloperError,
  ErrorDef,
  errorI18n,
  hookReplyTool,
  ServiceUnavailableError,
  sourceHooks,
  systemInfo,
  defineNamespace,
} from '@leyyo/core';
import {
  Config,
  MultipleError,
  config,
  Field,
  HookSet,
  Secret,
  sourceHookTool,
  sourceSettings,
  hub,
  HubTimeoutError,
  messagingHookTool,
  messagingPolicyTool,
  type MessagingHook,
  type MessagingPolicy,
  type SourceClosed,
  type SourceHook,
  type SourceOpened,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

/** The FQN prefix of the errors of this test file. */
const FQN = defineNamespace('hook-test');

@Config('hook.test.PoolConfig', { prefix: 'HT_POOL' })
class PoolConfig {
  @Field('leyyo.core.Integer | undefined')
  max: number | undefined;
  @Field('leyyo.core.PlainText | undefined')
  @Secret()
  token: string | undefined;
}

interface DriverOptions {
  readonly host: string;
  readonly password?: string | undefined;
  readonly pool?: { readonly max?: number | undefined; readonly token?: string | undefined };
  readonly tags?: readonly string[];
  readonly credential?: object;
}

@Config('hook.test.DriverConfig', { prefix: 'HT_DRIVER', onDemand: true })
class DriverConfig implements DriverOptions {
  @Field('leyyo.core.PlainText')
  host!: string;
  @Field('leyyo.core.PlainText | undefined')
  @Secret()
  password: string | undefined;
  @Field(PoolConfig)
  pool!: PoolConfig;
}

/** A driver connection, for its class name. */
class FakeDriver {
  readonly tech = 'fake';
}

const KEY = { id: 'k1', secret: 'hook-test-key' };

afterEach(() => {
  vi.useRealTimers();
  config.$testReset();
  sourceHooks.$testReset();
  hub.$testReset();
  messagingHookTool.$testReset();
  developerWarnings.$testReset();
});

describe('digests', () => {
  test('[common-t675] the same secret and key give the same digest, another key another one', () => {
    const one = sourceHookTool.digest('Fener77!!', KEY);
    testMatch.same(one, sourceHookTool.digest('Fener77!!', KEY));
    assert.equal(one.algorithm, 'hmac-sha256');
    assert.equal(one.keyId, 'k1');
    assert.match(one.value, /^[0-9a-f]{64}$/);
    assert.ok(!one.value.includes('Fener'));
    assert.notEqual(
      sourceHookTool.digest('Fener77!!', { id: 'k2', secret: 'other' }).value,
      one.value,
    );
    assert.notEqual(sourceHookTool.digest('other', KEY).value, one.value);
  });
});

describe('hook sets', () => {
  test('[common-t676] an empty set builds nothing', async () => {
    const hooks = new HookSet<SourceHook>('test', '@leyyo/core');
    let built = 0;
    hooks.$leyyo.emit('opened', () => {
      built += 1;
      return {};
    });
    await testTool.settle();
    assert.equal(hooks.isEmpty, true);
    assert.equal(built, 0);
  });

  test('[common-t677] a hook object gets its event, a transport the channel {area}.{event}', async () => {
    const hooks = new HookSet<SourceHook & { runStarted?(e: object): void }>('test', '@leyyo/core');
    const got: object[] = [];
    const sent: { channel: string; data: object }[] = [];
    hooks.add({ opened: (e) => void got.push(e) });
    hooks.add(testTool.transport(sent));
    hooks.$leyyo.emit('opened', () => ({ a: 1 }));
    hooks.$leyyo.emit('runStarted', () => ({ b: 2 }));
    await testTool.settle();
    testMatch.same(got, [{ a: 1 }]);
    testMatch.same(sent, [
      { channel: 'test.opened', data: { a: 1 } },
      { channel: 'test.run-started', data: { b: 2 } },
    ]);
    assert.equal(hooks.$leyyo.transports.length, 1);
  });

  test('[common-t678] a failing hook is dropped and never reaches the caller', async () => {
    const hooks = new HookSet<SourceHook>('test', '@leyyo/core');
    const got: object[] = [];
    hooks.add({ opened: () => Promise.reject(new Error('down')) });
    hooks.add({
      opened: () => {
        throw new Error('sync');
      },
    });
    hooks.add({ opened: (e) => void got.push(e) });
    assert.doesNotThrow(() => {
      hooks.$leyyo.emit('opened', () => ({ a: 1 }));
    });
    await testTool.settle();
    testMatch.same(got, [{ a: 1 }]);
  });

  test('[common-t679] deliver waits for every hook and resolves when all took the event', async () => {
    const hooks = new HookSet<SourceHook>('test', '@leyyo/core');
    const got: object[] = [];
    const sent: { channel: string; data: object }[] = [];
    hooks.add({
      opened: async (e) => {
        await testTool.settle();
        got.push(e);
      },
    });
    hooks.add({ closed: () => undefined });
    hooks.add(testTool.transport(sent));
    await hooks.$leyyo.deliver('opened', () => ({ a: 1 }));
    testMatch.same(got, [{ a: 1 }]);
    testMatch.same(sent, [{ channel: 'test.opened', data: { a: 1 } }]);
  });

  test('[common-t680] deliver rejects with the failure of a hook, or all of them', async () => {
    const hooks = new HookSet<SourceHook>('test', '@leyyo/core');
    const down = new Error('down');
    hooks.add({ opened: () => Promise.reject(down) });
    hooks.add({ opened: () => undefined });
    await assert.rejects(
      hooks.$leyyo.deliver('opened', () => ({})),
      (e: unknown) => {
        assert.equal(e, down);
        return true;
      },
    );
    hooks.add({
      opened: () => {
        throw new Error('sync');
      },
    });
    const error = await hooks.$leyyo
      .deliver('opened', () => ({}))
      .then(
        () => undefined,
        (e: unknown) => e,
      );
    assert.ok(error instanceof MultipleError);
    assert.equal(error.items.length, 2);
  });

  test('[common-t681] a transport that throws at once or returns no promise never reaches the caller', async () => {
    const hooks = new HookSet<SourceHook>('test', '@leyyo/core');
    const got: object[] = [];
    hooks.add({
      send: () => {
        throw new Error('sync');
      },
      request: () => Promise.reject(new Error('no request')),
      consume: () => Promise.resolve(() => Promise.resolve()),
    });
    hooks.add({
      send: () => undefined as unknown as Promise<void>,
      request: () => Promise.reject(new Error('no request')),
      consume: () => Promise.resolve(() => Promise.resolve()),
    });
    hooks.add({ opened: (e) => void got.push(e) });
    assert.doesNotThrow(() => {
      hooks.$leyyo.emit('opened', () => ({ a: 1 }));
    });
    await testTool.settle();
    testMatch.same(got, [{ a: 1 }]);
  });
});

describe('data-source events', () => {
  test('[common-t682] options: plain fields as they are, secrets digested, objects left out', async () => {
    const hooks = new HookSet<SourceHook>('test', '@leyyo/core');
    const got: SourceOpened[] = [];
    hooks.add({ opened: (e) => void got.push(e) }, { digestKey: KEY });
    const options: DriverOptions = {
      host: 'db',
      password: 'Fener77!!',
      pool: { max: 5, token: 't0k' },
      tags: ['a', 'b'],
      credential: new FakeDriver(),
    };
    const settings = sourceSettings.of(
      options,
      DriverConfig,
      { area: 'test', name: 'main' },
      'main',
    );
    sourceHookTool.opened(hooks, {
      area: 'test',
      tech: 'fake',
      name: 'main',
      driver: new FakeDriver(),
      settings,
      options,
      library: { ssl: true },
    });
    await testTool.settle();
    const [event] = got;
    testMatch.like(event, {
      area: 'test',
      tech: 'fake',
      name: 'main',
      driver: 'FakeDriver',
      given: 'options',
      hasNative: true,
      omitted: ['credential'],
    });
    assert.equal(event?.config, undefined);
    assert.equal(event?.fields['host'], 'db');
    testMatch.same(event.fields['tags'], ['a', 'b']);
    testMatch.same(event.fields['password'], sourceHookTool.digest('Fener77!!', KEY));
    testMatch.same(event.fields['pool'], { max: 5, token: sourceHookTool.digest('t0k', KEY) });
    assert.ok(!JSON.stringify(event).includes('Fener77'));
  });

  test('[common-t1362] options of a driver without a config class: secret keys and credentials never go out as they are', async () => {
    const hooks = new HookSet<SourceHook>('test', '@leyyo/core');
    const got: SourceOpened[] = [];
    hooks.add({ opened: (e) => void got.push(e) }, { digestKey: KEY });
    const options = {
      host: 'db',
      basicAuth: { username: 'ada', password: 'Fener77!!' },
      headers: { Authorization: 'Bearer abc.def', accept: 'json' },
    };
    const settings = sourceSettings.of(options, undefined, { area: 'test', name: 'main' }, 'main');
    sourceHookTool.opened(hooks, {
      area: 'test',
      tech: 'fake',
      name: 'main',
      driver: new FakeDriver(),
      settings,
      options,
      library: {},
    });
    await testTool.settle();
    const written = JSON.stringify(got);
    assert.ok(!written.includes('Fener77'), written);
    assert.ok(!written.includes('abc.def'), written);
    assert.equal(got[0]?.fields['host'], 'db');
  });

  test('[common-t683] without a key secrets are left out; a config names its section and keys', async () => {
    config.load({
      sources: [testTool.source({ HT_DRIVER_HOST: 'db', HT_DRIVER_PASSWORD: 'p' }, 'env')],
    });
    const hooks = new HookSet<SourceHook>('test', '@leyyo/core');
    const got: SourceOpened[] = [];
    hooks.add({ opened: (e) => void got.push(e) });
    const settings = sourceSettings.of<DriverOptions, DriverConfig>(
      'hook.test.DriverConfig',
      DriverConfig,
      { area: 'test', name: 'main' },
      'main',
    );
    const read = sourceSettings.read(settings, { area: 'test', name: 'main' });
    const options = 'config' in read ? read.config : read.options;
    sourceHookTool.opened(hooks, {
      area: 'test',
      tech: 'fake',
      name: 'main',
      driver: new FakeDriver(),
      settings,
      options,
      library: undefined,
    });
    await testTool.settle();
    const [event] = got;
    assert.equal(event?.given, 'config');
    assert.equal(event.hasNative, false);
    assert.equal(event.fields['host'], 'db');
    assert.equal(event.fields['password'], undefined);
    assert.ok(event.omitted.includes('password'));
    assert.equal(event.config?.fqn, 'hook.test.DriverConfig');
    assert.equal(event.config.prefix, 'HT_DRIVER');
    assert.ok(event.config.keys.map((k) => k.key).includes('HT_DRIVER_HOST'));
  });

  test('[common-t684] closed tells how long the connection was open', async () => {
    const hooks = new HookSet<SourceHook>('test', '@leyyo/core');
    const got: SourceClosed[] = [];
    hooks.add({ closed: (e) => void got.push(e) });
    sourceHookTool.closed(hooks, {
      area: 'test',
      tech: 'fake',
      name: 'main',
      openedAt: Date.now() - 50,
    });
    await testTool.settle();
    assert.ok((got[0]?.openMs ?? 0) >= 50);
    assert.equal(got[0]?.name, 'main');
  });
});

describe('hook replies', () => {
  test('[common-t685] an answer is unwrapped as its data', () => {
    const reply = hookReplyTool.ok({ ids: ['a'] });
    assert.equal(hookReplyTool.isReply(reply), true);
    testMatch.same(hookReplyTool.unwrap(reply), { ids: ['a'] });
  });

  test('[common-t686] a registered error comes back as its class with its params', () => {
    const reply = hookReplyTool.fail(new ConflictError({ job: 'x' }));
    assert.equal(hookReplyTool.isReply(JSON.parse(JSON.stringify(reply))), true);
    let thrown: unknown;
    try {
      hookReplyTool.unwrap(JSON.parse(JSON.stringify(reply)) as typeof reply);
    } catch (e) {
      thrown = e;
    }
    assert.ok(thrown instanceof ConflictError);
    assert.equal(thrown.params['job'], 'x');
  });

  test('[common-t1410] a failed reply carries its status, so an unknown class keeps a client status', () => {
    @ErrorDef({ fqn: 'test.hook.SlotTakenError', status: 409 })
    class SlotTakenError extends BaseError {}
    const reply = hookReplyTool.fail(new SlotTakenError({ slot: 3 }));
    assert.ok(!reply.isOk);
    assert.equal(reply.status, 409);
    assert.equal(reply.error.params['$status'], undefined);
    let thrown: unknown;
    try {
      hookReplyTool.unwrap({ ...reply, error: { ...reply.error, name: 'other.SlotTakenError' } });
    } catch (e) {
      thrown = e;
    }
    assert.ok(thrown instanceof ConflictError);
    assert.equal(thrown.name, 'other.SlotTakenError');
    assert.equal(thrown.params['slot'], 3);
  });

  test('[common-t687] an unknown name keeps its name; a foreign error leaves as InternalServerError', () => {
    let thrown: unknown;
    try {
      hookReplyTool.unwrap({
        isOk: false,
        error: { name: 'JobLockedError', message: 'm', params: {} },
      });
    } catch (e) {
      thrown = e;
    }
    assert.ok(thrown instanceof BaseError);
    assert.equal(thrown.name, 'JobLockedError');
    const foreign = hookReplyTool.fail(new Error('secret detail'));
    assert.equal(foreign.isOk, false);
    assert.equal(foreign.error.name, 'leyyo.core.InternalServerError');
    assert.ok(!JSON.stringify(foreign).includes('secret detail'));
    assert.equal(hookReplyTool.isReply({ isOk: false }), false);
    assert.equal(hookReplyTool.isReply('x'), false);
  });

  test('[common-t688] a developer error and a 5xx leave as a bare InternalServerError', () => {
    for (const error of [
      new DeveloperError('leyyo.test.wrong-setup', 'secret setup detail', { key: 'k' }),
      new ServiceUnavailableError({ host: 'db-internal' }),
    ]) {
      const reply = hookReplyTool.fail(error);
      assert.equal(!reply.isOk && reply.error.name, 'leyyo.core.InternalServerError');
      assert.ok(!JSON.stringify(reply).includes('secret setup detail'));
      assert.ok(!JSON.stringify(reply).includes('db-internal'));
    }
  });
});

describe('hook replies made like HTTP answers (common-154)', () => {
  @ErrorDef(FQN, { isShown: true })
  class MaintenanceError extends ServiceUnavailableError {
    static override readonly defMessage: string = 'Down for maintenance until {{until}}';
  }
  @ErrorDef(FQN)
  class JobLockedError extends ConflictError {
    static override readonly defMessage: string = 'Job {{job}} is locked';
  }

  test('[common-t689] a shown 5xx leaves with its name and message, like an HTTP answer', () => {
    const reply = hookReplyTool.fail(new MaintenanceError({ until: 'noon' }));
    testMatch.like(reply, {
      isOk: false,
      error: { name: 'hook-test.MaintenanceError', message: 'Down for maintenance until noon' },
    });
  });

  test('[common-t690] the message is in the language of the call', () => {
    const translations: Readonly<Record<string, Readonly<Record<string, string>>>> = {
      tr: { 'hook-test.JobLockedError': '{{job}} işi kilitli' },
    };
    errorI18n.use({ text: (key, locale) => translations[locale]?.[key] });
    onTestFinished(() => {
      errorI18n.$testReset();
    });
    asl.$test({}, () => {
      callLanguage.set('tr');
      const reply = hookReplyTool.fail(new JobLockedError({ job: 'x' }));
      testMatch.like(reply, { error: { message: 'x işi kilitli' } });
      assert.equal('time' in (reply.isOk ? {} : reply.error), false);
    });
  });
});

describe('the origin of source events', () => {
  test('[common-t691] opened and closed name the service and the pod', async () => {
    const hooks = new HookSet<SourceHook>('test', '@leyyo/core');
    const got: (SourceOpened | SourceClosed)[] = [];
    hooks.add({ opened: (e) => void got.push(e), closed: (e) => void got.push(e) });
    const options: DriverOptions = { host: 'db' };
    sourceHookTool.opened(hooks, {
      area: 'test',
      tech: 'fake',
      name: 'main',
      driver: new FakeDriver(),
      settings: sourceSettings.of(options, DriverConfig, { area: 'test', name: 'main' }, 'main'),
      options,
      library: undefined,
    });
    sourceHookTool.closed(hooks, {
      area: 'test',
      tech: 'fake',
      name: 'main',
      openedAt: Date.now(),
    });
    await testTool.settle();
    assert.equal(got.length, 2);
    for (const event of got) {
      assert.equal(event.service, systemInfo.serviceName ?? 'unknown');
      assert.equal(event.pod, systemInfo.hostname);
    }
  });
});

describe('hooks of every source and of one connection', () => {
  const open = (area: HookSet<SourceHook>, own?: HookSet<SourceHook>): void => {
    const options: DriverOptions = { host: 'db' };
    sourceHookTool.opened(area, {
      area: 'test',
      tech: 'fake',
      name: 'main',
      driver: new FakeDriver(),
      settings: sourceSettings.of(options, DriverConfig, { area: 'test', name: 'main' }, 'main'),
      options,
      library: undefined,
      own,
    });
  };
  const recorder = (got: string[], label: string): SourceHook => ({
    opened: () => void got.push(label),
  });

  test('[common-t692] a hook of every source takes the events of an area with no hooks of its own', async () => {
    const got: string[] = [];
    const sent: { channel: string; data: object }[] = [];
    sourceHooks.hook(recorder(got, 'every'));
    sourceHooks.hook(testTool.transport(sent));
    open(new HookSet<SourceHook>('test', '@leyyo/core'));
    await testTool.settle();
    testMatch.same(got, ['every']);
    testMatch.same(
      sent.map((s) => s.channel),
      ['test.opened'],
    );
  });

  test('[common-t693] a connection with hooks of its own skips the defaults', async () => {
    const got: string[] = [];
    const area = new HookSet<SourceHook>('test', '@leyyo/core');
    area.add(recorder(got, 'area'));
    sourceHooks.hook(recorder(got, 'every'));
    const own = new HookSet<SourceHook>('test', '@leyyo/core');
    own.add(recorder(got, 'own'));
    open(area, own);
    open(area);
    await testTool.settle();
    testMatch.same(got, ['own', 'every', 'area']);
  });

  test('[common-t694] a default with override replaces the hooks of the connection', async () => {
    const got: string[] = [];
    const area = new HookSet<SourceHook>('test', '@leyyo/core');
    area.add(recorder(got, 'area'));
    sourceHooks.hook(recorder(got, 'every'), { override: true });
    const own = new HookSet<SourceHook>('test', '@leyyo/core');
    own.add(recorder(got, 'own'));
    open(area, own);
    await testTool.settle();
    testMatch.same(got, ['every']);
  });

  test('[common-t695] with no hook anywhere nothing is built', async () => {
    let built = 0;
    const area = new HookSet<SourceHook>('test', '@leyyo/core');
    assert.equal(area.$leyyo.isIdle({ defaults: [] }), true);
    area.$leyyo.emit('opened', () => {
      built += 1;
      return {};
    });
    await testTool.settle();
    assert.equal(built, 0);
  });

  test('[common-t696] the hub sends the events of every source through the transport of the area sources', async () => {
    const central: { channel: string; data: object }[] = [];
    const registry: { channel: string; data: object }[] = [];
    hub.use(testTool.transport(central));
    open(new HookSet<SourceHook>('test', '@leyyo/core'));
    await testTool.settle();
    testMatch.same(
      central.map((s) => s.channel),
      ['test.opened'],
    );
    hub.$testReset();
    sourceHooks.$testReset();
    hub.use(testTool.transport(central));
    hub.use(testTool.transport(registry), { areas: ['sources'] });
    open(new HookSet<SourceHook>('test', '@leyyo/core'));
    await testTool.settle();
    assert.equal(central.length, 1);
    testMatch.same(
      registry.map((s) => s.channel),
      ['test.opened'],
    );
  });
});

describe('messaging endpoints', () => {
  test('[common-t697] endpoints go up once, the refresh sends the declared and the used ones again', async () => {
    const sent: { channel: string; data: object }[] = [];
    sourceHooks.hook(testTool.transport(sent));
    const area = new HookSet<MessagingHook>('broker', '@leyyo/core');
    const input = {
      area: 'broker',
      tech: 'kafka',
      source: 'main',
      role: 'reader',
      target: 'orders.order-created',
      group: 'billing.invoice-generator',
      mode: 'shared',
    } as const;
    messagingHookTool.declared(area, input);
    messagingHookTool.declared(area, input);
    const mark = messagingHookTool.observer(area, input);
    mark();
    mark();
    const idle = messagingHookTool.observer(area, { ...input, target: 'orders.order-paid' });
    messagingHookTool.assigned(area, { ...input, details: { partitions: [0, 3] } });
    messagingHookTool.assigned(area, { ...input, details: { partitions: [0, 3] } });
    messagingHookTool.assigned(area, { ...input, details: { partitions: [1] } });
    await testTool.settle();
    testMatch.same(
      sent.map((s) => s.channel),
      [
        'broker.endpoint-declared',
        'broker.endpoint-observed',
        'broker.endpoint-assigned',
        'broker.endpoint-assigned',
      ],
    );
    testMatch.like(sent[0]?.data, {
      role: 'reader',
      target: 'orders.order-created',
      group: 'billing.invoice-generator',
      kind: 'declared',
    });
    testMatch.like(sent[3]?.data, { kind: 'assigned', details: { partitions: [1] } });
    sent.length = 0;
    messagingHookTool.$testRefresh();
    await testTool.settle();
    testMatch.same(
      sent.map((s) => s.channel),
      ['broker.endpoint-declared', 'broker.endpoint-observed'],
    );
    sent.length = 0;
    messagingHookTool.$testRefresh();
    idle();
    await testTool.settle();
    testMatch.same(
      sent.map((s) => `${s.channel} ${(s.data as { target: string }).target}`),
      [
        'broker.endpoint-declared orders.order-created',
        'broker.endpoint-observed orders.order-paid',
      ],
    );
  });

  test('[common-t2074] without a hook no messaging endpoint is remembered and no timer runs', async () => {
    vi.useFakeTimers();
    const timers = vi.getTimerCount();
    const area = new HookSet<MessagingHook>('broker', '@leyyo/core');
    const input = {
      area: 'broker',
      tech: 'kafka',
      source: 'main',
      role: 'reader',
      target: 'orders.order-created',
    } as const;
    messagingHookTool.declared(area, input);
    messagingHookTool.assigned(area, { ...input, details: { partitions: [0] } });
    const mark = messagingHookTool.observer(area, input);
    mark();
    assert.equal(vi.getTimerCount(), timers);
    // Nothing was kept: a hook attached afterwards gets nothing from a refresh.
    const sent: { channel: string; data: object }[] = [];
    sourceHooks.hook(testTool.transport(sent));
    messagingHookTool.$testRefresh();
    await vi.advanceTimersByTimeAsync(10);
    testMatch.same(sent, []);
    assert.equal(vi.getTimerCount(), timers);
  });

  test('[common-t2329] a messaging endpoint whose report fails is sent again soon', async () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const sent: { channel: string; data: object }[] = [];
    let isDown = true;
    const area = new HookSet<MessagingHook>('broker', '@leyyo/core');
    area.add({
      send: (channel: string, data: unknown) => {
        if (isDown) {
          return Promise.reject(new Error('refused'));
        }
        sent.push({ channel, data: data as object });
        return Promise.resolve();
      },
      request: () => Promise.reject(new Error('no request')),
      consume: () => Promise.resolve(() => Promise.resolve()),
    });
    messagingHookTool.declared(area, {
      area: 'broker',
      tech: 'kafka',
      source: 'main',
      role: 'writer',
      target: 'orders.order-created',
    });
    await vi.advanceTimersByTimeAsync(3000);
    isDown = false;
    await vi.advanceTimersByTimeAsync(10_000);
    testMatch.same(
      sent.map((s) => s.channel),
      ['broker.endpoint-declared'],
    );
  });

  test('[common-t2075] a hook attached late takes the endpoints declared and used from then on', async () => {
    vi.useFakeTimers();
    const timers = vi.getTimerCount();
    const area = new HookSet<MessagingHook>('broker', '@leyyo/core');
    const input = {
      area: 'broker',
      tech: 'kafka',
      source: 'main',
      role: 'reader',
      target: 'orders.order-created',
    } as const;
    const mark = messagingHookTool.observer(area, input);
    mark();
    const sent: { channel: string; data: object }[] = [];
    sourceHooks.hook(testTool.transport(sent));
    mark();
    mark();
    messagingHookTool.declared(area, { ...input, target: 'orders.order-paid' });
    await vi.advanceTimersByTimeAsync(10);
    testMatch.same(
      sent.map((s) => `${s.channel} ${(s.data as { target: string }).target}`),
      [
        'broker.endpoint-observed orders.order-created',
        'broker.endpoint-declared orders.order-paid',
      ],
    );
    assert.equal(vi.getTimerCount(), timers + 1);
    // The hook goes: the next refresh forgets the endpoints and ends the timer.
    sourceHooks.$testReset();
    await vi.advanceTimersByTimeAsync(7 * 24 * 60 * 60 * 1000);
    assert.equal(vi.getTimerCount(), timers);
  });

  test('[common-t2079] messaging endpoints declared before a hook are warned about once when it comes, never without one', () => {
    const lines = logger.$testCapture();
    const early = (): typeof lines =>
      lines.filter((l) => l.error?.code === 'leyyo.core.hub.endpoints.early');
    const area = new HookSet<MessagingHook>('broker', '@leyyo/core');
    const other = new HookSet<MessagingHook>('queue', '@leyyo/core');
    const input = {
      area: 'broker',
      tech: 'kafka',
      source: 'main',
      role: 'reader',
      target: 'orders.order-created',
    } as const;
    messagingHookTool.declared(area, input);
    messagingHookTool.declared(area, { ...input, target: 'orders.order-paid' });
    // A hook of another area takes nothing of this one.
    other.add({});
    assert.equal(early().length, 0);
    const sent: { channel: string; data: object }[] = [];
    area.add(testTool.transport(sent));
    assert.equal(early().length, 1);
    testMatch.like(early()[0], { level: 'warn' });
    assert.match(early()[0]?.error?.message ?? '', /broker/);
    sourceHooks.hook(testTool.transport());
    assert.equal(early().length, 1);
    testMatch.same(sent, []);
  });

  test('[common-t2080] a messaging area that can be read again declares its early endpoints when a hook comes', async () => {
    const lines = logger.$testCapture();
    const area = new HookSet<MessagingHook>('broker', '@leyyo/core');
    const input = {
      area: 'broker',
      tech: 'kafka',
      source: 'main',
      role: 'reader',
      target: 'orders.order-created',
    } as const;
    let reads = 0;
    messagingHookTool.registerSource(area, () => {
      reads += 1;
      return [input];
    });
    messagingHookTool.declared(area, input);
    assert.equal(reads, 0);
    const sent: { channel: string; data: object }[] = [];
    sourceHooks.hook(testTool.transport(sent));
    await testTool.settle();
    assert.equal(reads, 1);
    testMatch.same(
      sent.map((s) => `${s.channel} ${(s.data as { target: string }).target}`),
      ['broker.endpoint-declared orders.order-created'],
    );
    testMatch.same(
      lines.filter((l) => l.error?.code === 'leyyo.core.hub.endpoints.early'),
      [],
    );
  });
});

describe('messaging policies', () => {
  const self = systemInfo.serviceName ?? 'unknown';
  const policy: MessagingPolicy = {
    target: 'orders.order-created',
    owner: 'order-service',
    access: { writers: ['import-service'], readers: ['billing-service'] },
    isSensitive: true,
    category: 'order',
  };

  test('[common-t698] the owner always writes, a list limits its role, no list allows every service', () => {
    assert.equal(messagingPolicyTool.isAllowed(policy, 'writer', 'order-service'), true);
    assert.equal(messagingPolicyTool.isAllowed(policy, 'writer', 'import-service'), true);
    assert.equal(messagingPolicyTool.isAllowed(policy, 'writer', 'billing-service'), false);
    assert.equal(messagingPolicyTool.isAllowed(policy, 'reader', 'billing-service'), true);
    assert.equal(messagingPolicyTool.isAllowed(policy, 'reader', 'order-service'), false);
    const open: MessagingPolicy = { target: 'x', owner: 'order-service' };
    assert.equal(messagingPolicyTool.isAllowed(open, 'reader', 'any-service'), true);
    assert.equal(messagingPolicyTool.isAllowed(undefined, 'writer', 'any-service'), true);
    assert.equal(messagingPolicyTool.nameOf(policy), 'orders.order-created');
    assert.equal(messagingPolicyTool.nameOf('orders.order-paid'), 'orders.order-paid');
    assert.equal(messagingPolicyTool.policyOf('orders.order-paid'), undefined);
  });

  test('[common-t699] a declared reader or writer outside the policy is a developer error', () => {
    assert.throws(() => {
      messagingPolicyTool.checkDeclared('broker', policy, 'reader');
    }, DeveloperError);
    let caught: unknown;
    try {
      messagingPolicyTool.checkDeclared('broker', policy, 'writer');
    } catch (e) {
      caught = e;
    }
    assert.ok(caught instanceof DeveloperError);
    testMatch.like(caught.params, {
      $code: 'leyyo.core.messaging.not-allowed',
      target: 'orders.order-created',
      role: 'writer',
      owner: 'order-service',
    });
    const mine: MessagingPolicy = { ...policy, owner: self };
    assert.doesNotThrow(() => {
      messagingPolicyTool.checkDeclared('broker', mine, 'writer');
    });
    assert.doesNotThrow(() => {
      messagingPolicyTool.checkDeclared('broker', 'orders.x', 'reader');
    });
  });

  test('[common-t700] endpoint reports carry the policy and say when the service is outside it', async () => {
    const sent: { channel: string; data: object }[] = [];
    sourceHooks.hook(testTool.transport(sent));
    const area = new HookSet<MessagingHook>('broker', '@leyyo/core');
    messagingHookTool.declared(area, {
      area: 'broker',
      tech: 'kafka',
      source: 'main',
      role: 'reader',
      target: policy.target,
      policy,
    });
    await testTool.settle();
    testMatch.like(sent[0]?.data, {
      target: 'orders.order-created',
      policy: { owner: 'order-service', isSensitive: true, category: 'order' },
      isOutsidePolicy: true,
    });
  });
});

describe('paused and resumed readers', () => {
  test('[common-t701] the new state goes up with the reason and the sender of the command', async () => {
    const sent: { channel: string; data: object }[] = [];
    sourceHooks.hook(testTool.transport(sent));
    const area = new HookSet<MessagingHook>('broker', '@leyyo/core');
    const input = {
      area: 'broker',
      tech: 'kafka',
      source: 'main',
      role: 'reader',
      target: 'orders.order-created',
      group: 'billing.invoice-generator',
    } as const;
    messagingHookTool.paused(area, input, { reason: 'downstream is down', by: 'ops' });
    messagingHookTool.resumed(area, input, {});
    await testTool.settle();
    testMatch.same(
      sent.map((s) => s.channel),
      ['broker.endpoint-paused', 'broker.endpoint-resumed'],
    );
    testMatch.like(sent[0]?.data, {
      kind: 'paused',
      target: 'orders.order-created',
      change: { reason: 'downstream is down', by: 'ops' },
    });
    testMatch.like(sent[1]?.data, { kind: 'resumed', change: {} });
  });
});

describe('limits of the hooks', () => {
  test('[common-t702] a hook that never settles fails deliver after HUB_CALL_TIMEOUT_MS', async () => {
    config.load({ sources: [testTool.source({ HUB_CALL_TIMEOUT_MS: 20 }, 'env')] });
    const hooks = new HookSet<SourceHook>('test', '@leyyo/core');
    hooks.add({ opened: () => new Promise<void>(() => undefined) });
    const error = await testTool.rejectionOf(hooks.$leyyo.deliver('opened', () => ({})));
    assert.ok(error instanceof HubTimeoutError);
    testMatch.like(error.params, { step: 'hook', area: 'test', event: 'opened', timeoutMs: 20 });
  });

  test('[common-t703] details with a bigint or a cycle are reported, not thrown', async () => {
    const sent: { channel: string; data: object }[] = [];
    sourceHooks.hook(testTool.transport(sent));
    const area = new HookSet<MessagingHook>('broker', '@leyyo/core');
    const looped: Record<string, unknown> = { offset: 12n };
    looped['self'] = looped;
    const input = {
      area: 'broker',
      tech: 'kafka',
      source: 'main',
      role: 'reader',
      target: 'rentals.rental-started',
      group: 'velo.rentals',
      mode: 'shared',
    } as const;
    assert.doesNotThrow(() => {
      messagingHookTool.assigned(area, { ...input, details: looped });
    });
    await testTool.settle();
    assert.equal(sent.filter((e) => e.channel === 'broker.endpoint-assigned').length, 1);
  });

  test('[common-t704] the refresh sends a hundred endpoints at once, the next ones a second later', async () => {
    const sent: { channel: string; data: object }[] = [];
    sourceHooks.hook(testTool.transport(sent));
    const area = new HookSet<MessagingHook>('broker', '@leyyo/core');
    for (let index = 0; index < 150; index++) {
      messagingHookTool.declared(area, {
        area: 'broker',
        tech: 'kafka',
        source: 'main',
        role: 'writer',
        target: `bikes.bike-${String(index)}`,
      });
    }
    await testTool.settle();
    sent.length = 0;
    messagingHookTool.$testRefresh();
    await testTool.settle();
    assert.equal(sent.length, 100);
    await testTool.until(() => sent.length === 150, { timeoutMs: 3000, intervalMs: 50 });
  });
});
