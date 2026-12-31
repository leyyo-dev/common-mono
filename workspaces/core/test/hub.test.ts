import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  BaseError,
  callEndpointTool,
  config,
  DeveloperError,
  hub,
  hubSigning,
  logger,
  messagingCommandTool,
  type MessagingReaderCommand,
  systemInfo,
  testResets,
  type HookTransport,
  type HubTopics,
  type LogRecord,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';
import { generateKeyPairSync } from 'node:crypto';

afterEach(async () => {
  vi.useRealTimers();
  await hub.stop();
  await testResets.$testRun();
});

describe('the hub', () => {
  test('[common-t710] without a transport nothing starts; a second transport is refused', async () => {
    await hub.start();
    const transport = testTool.transport();
    hub.use(transport);
    assert.throws(() => {
      hub.use(testTool.transport());
    }, DeveloperError);
    assert.throws(() => {
      hub.area({ name: 'calls' });
    }, DeveloperError);
  });
});

/** Topics in memory: each subscription with its topics, and a way to publish. */
class FakeTopics implements HubTopics {
  readonly subscriptions: (readonly string[])[] = [];
  private _handler:
    ((topic: string, key: string | undefined, data: unknown) => Promise<void>) | undefined;
  private _topics: readonly string[] = [];

  readonly modes: string[] = [];
  readonly handlers = new Map<
    string,
    (topic: string, key: string | undefined, data: unknown) => Promise<void>
  >();

  subscribe(
    topics: readonly string[],
    handler: (topic: string, key: string | undefined, data: unknown) => Promise<void>,
    options?: { mode: string },
  ): Promise<() => Promise<void>> {
    this.subscriptions.push(topics);
    this.modes.push(options?.mode ?? 'broadcast');
    this.handlers.set(options?.mode ?? 'broadcast', handler);
    this._handler = handler;
    this._topics = topics;
    return Promise.resolve(() => {
      this._handler = undefined;
      this._topics = [];
      return Promise.resolve();
    });
  }

  async publish(topic: string, data: unknown, key?: string): Promise<void> {
    if (this._topics.includes(topic)) {
      await this._handler?.(topic, key, data);
    }
  }
}

describe('domain topics', () => {
  test('[common-t711] a topic needed twice is one subscription; it stops with the last need', async () => {
    const topics = new FakeTopics();
    hub.useTopics(topics);
    const heard: string[] = [];
    // Needed before the start: subscribed when the hub starts.
    const stopA = hub.need('i18n', 'velo.order-status.i18n-catalog-changed', (d) => {
      heard.push(`a:${String(d)}`);
    });
    const stopB = hub.need('i18n', 'velo.order-status.i18n-catalog-changed', (d) => {
      heard.push(`b:${String(d)}`);
    });
    testMatch.same(topics.subscriptions, []);
    await hub.start();
    testMatch.same(hub.topics, ['velo.order-status.i18n-catalog-changed']);
    await topics.publish('velo.order-status.i18n-catalog-changed', 'x');
    const stopC = hub.need('entity', 'velo.brand.lookup-changed', () => {
      throw new Error('broken listener');
    });
    await hub.whenSynced();
    testMatch.same(hub.topics, [
      'velo.brand.lookup-changed',
      'velo.order-status.i18n-catalog-changed',
    ]);
    await topics.publish('velo.brand.lookup-changed', 'y');
    stopA();
    stopA();
    await hub.whenSynced();
    await topics.publish('velo.order-status.i18n-catalog-changed', 'z');
    stopB();
    stopC();
    await hub.whenSynced();
    testMatch.same(hub.topics, []);
    testMatch.same(heard, ['a:x', 'b:x', 'b:z']);
    assert.equal(topics.subscriptions.length, 2);
  });

  test('[common-t712] without useTopics needs are kept and nothing is heard', async () => {
    const stop = hub.need('entity', 'velo.brand.lookup-changed', () => undefined);
    await hub.start();
    testMatch.same(hub.topics, []);
    stop();
    assert.throws(() => {
      hub.useTopics(new FakeTopics());
      hub.useTopics(new FakeTopics());
    }, DeveloperError);
  });
});

describe('areas on their own', () => {
  test('[common-t713] an area takes its own transport and topic source, the others the default', async () => {
    config.load({ sources: [testTool.source({})] });
    const central = testTool.transport();
    const own = testTool.transport();
    hub.use(central);
    hub.area({ name: 'test-own', declare: () => ({ own: true }) });
    hub.use(own, { areas: ['test-own'] });
    assert.equal(hub.transportOf('test-own'), own);
    assert.equal(hub.transportOf('config'), central);
    assert.throws(() => {
      hub.use(testTool.transport(), { areas: ['test-own'] });
    }, DeveloperError);
    const lookups = new FakeTopics();
    const texts = new FakeTopics();
    hub.useTopics(lookups);
    hub.useTopics(texts, { areas: ['i18n'] });
    const heard: string[] = [];
    hub.need('entity', 'velo.brand.lookup-changed', (d) => {
      heard.push(`lookup:${String(d)}`);
    });
    hub.need('i18n', 'velo.brand.i18n-catalog-changed', (d) => {
      heard.push(`text:${String(d)}`);
    });
    await hub.start();
    testMatch.same(
      own.sent.map((s) => s.channel),
      ['test-own.declared'],
    );
    testMatch.same(lookups.subscriptions, [['velo.brand.lookup-changed']]);
    testMatch.same(texts.subscriptions, [['velo.brand.i18n-catalog-changed']]);
    await lookups.publish('velo.brand.lookup-changed', 1);
    await texts.publish('velo.brand.i18n-catalog-changed', 2);
    testMatch.same(heard, ['lookup:1', 'text:2']);
    testMatch.same(hub.topics, ['velo.brand.i18n-catalog-changed', 'velo.brand.lookup-changed']);
  });
});

describe('what of the hub is used', () => {
  test('[common-t2326] an area without a transport uses nothing; with one its channels follow their settings', () => {
    let canSet = false;
    const none = (): void => undefined;
    hub.area({
      name: 'used-a',
      declare: () => ({}),
      channels: [
        { channel: 'used-a.changed', mode: 'broadcast', apply: none },
        { channel: 'used-a.set', mode: 'shared', isOn: () => canSet, apply: none },
      ],
      resync: { channel: 'used-a.state', isOn: () => canSet, request: () => ({}), apply: none },
    });
    hub.area({ name: 'used-b', declare: () => ({}) });
    const states = (): unknown[] => hub.areas().filter((a) => a.area.startsWith('used-'));
    const areaA = (isAttached: boolean, on: boolean[]): object => ({
      area: 'used-a',
      isAttached,
      channels: [
        { channel: 'used-a.changed', direction: 'downstream', mode: 'broadcast', isOn: on[0] },
        { channel: 'used-a.set', direction: 'downstream', mode: 'shared', isOn: on[1] },
        { channel: 'used-a.state', direction: 'request', isOn: on[2] },
      ],
    });
    canSet = true;
    testMatch.same(states(), [
      areaA(false, [false, false, false]),
      { area: 'used-b', isAttached: false, channels: [] },
    ]);
    const transport: HookTransport = {
      send: () => Promise.resolve(),
      request: () => Promise.reject(new DeveloperError('not-used')),
      consume: () => Promise.resolve(() => Promise.resolve()),
    };
    hub.use(transport, { areas: ['used-a'] });
    testMatch.same(states(), [
      areaA(true, [true, true, true]),
      { area: 'used-b', isAttached: false, channels: [] },
    ]);
    canSet = false;
    testMatch.same(states()[0], areaA(true, [true, false, false]));
  });
});

describe('declarations', () => {
  test('[common-t1944] a declaration may be a promise; one that fails is logged and the others still go', async () => {
    config.load({ sources: [testTool.source({})] });
    const central = testTool.transport();
    hub.use(central);
    hub.area({ name: 'test-async', declare: () => Promise.resolve({ loaded: true }) });
    hub.area({
      name: 'test-broken',
      declare: () => Promise.reject(new Error('the lazy classes did not load')),
    });
    const lines = logger.$testCapture();
    await hub.start();
    testMatch.like(central.sent.find((s) => s.channel === 'test-async.declared')?.data, {
      loaded: true,
    });
    assert.equal(
      central.sent.some((s) => s.channel === 'test-broken.declared'),
      false,
    );
    assert.equal(
      lines.filter((l) => l.message === 'a hub declaration could not be built').length,
      1,
    );
  });
});

describe('shared needs', () => {
  test('[common-t714] a shared need has a consumer of its own and its failures fail the message', async () => {
    const topics = new FakeTopics();
    hub.useTopics(topics);
    hub.need('entity', 'velo.brand.lookup-changed', () => {
      throw new Error('cache gone');
    });
    hub.need(
      'entity',
      'velo.brand.ref-changed',
      () => {
        throw new Error('database down');
      },
      { mode: 'shared' },
    );
    await hub.start();
    testMatch.same([...topics.modes].sort(), ['broadcast', 'shared']);
    const broadcast = topics.handlers.get('broadcast');
    const shared = topics.handlers.get('shared');
    assert.ok(broadcast !== undefined && shared !== undefined);
    await assert.doesNotReject(async () => {
      await broadcast('velo.brand.lookup-changed', undefined, {});
    });
    await assert.rejects(
      async () => {
        await shared('velo.brand.ref-changed', undefined, {});
      },
      { message: /database down/ },
    );
  });
});

describe('reader commands', () => {
  test('[common-t715] without a package that brings commands nothing pauses; a brought pause holds until a resume', async () => {
    const calls: string[] = [];
    const control = {
      pause: (c: MessagingReaderCommand) => void calls.push(`pause ${c.target ?? '*'}`),
      resume: (c: MessagingReaderCommand) => void calls.push(`resume ${c.target ?? '*'}`),
    };
    const heard: string[] = [];
    messagingCommandTool.register('testq', control);
    messagingCommandTool.$leyyo.onRegister((area) => heard.push(area));
    messagingCommandTool.register('testr', control);
    testMatch.same(heard, testMatch.someOf(['testq', 'testr']));
    const reader = { source: 'main', target: 'jobs.b' };
    assert.equal(messagingCommandTool.pauseOf('testq', reader), undefined);
    await messagingCommandTool.$leyyo.pause('testq', { target: 'jobs.b', reason: 'down' });
    await messagingCommandTool.$leyyo.pause('testq', {
      service: 'another-service',
      target: 'jobs.c',
    });
    assert.equal(messagingCommandTool.pauseOf('testq', reader)?.reason, 'down');
    assert.equal(messagingCommandTool.matches({ pod: 'another-pod' }, reader), false);
    assert.equal(
      messagingCommandTool.matches({ service: systemInfo.serviceName ?? 'unknown' }, reader),
      true,
    );
    await messagingCommandTool.$leyyo.resume('testq', { target: 'jobs.b' });
    assert.equal(messagingCommandTool.pauseOf('testq', reader), undefined);
    testMatch.same(calls, ['pause jobs.b', 'resume jobs.b']);
  });

  test('[common-t716] a pause sent again replaces the one it repeats', async () => {
    const control = { pause: () => undefined, resume: () => undefined };
    messagingCommandTool.register('tests', control);
    const reader = { source: 'main', target: 'jobs.d' };
    for (let index = 0; index < 1000; index += 1) {
      await messagingCommandTool.$leyyo.pause('tests', {
        target: 'jobs.d',
        reason: `try ${String(index)}`,
      });
    }
    assert.equal(messagingCommandTool.pauseOf('tests', reader)?.reason, 'try 999');
    await messagingCommandTool.$leyyo.resume('tests', { target: 'jobs.d' });
    assert.equal(messagingCommandTool.pauseOf('tests', reader), undefined);
  });
});

describe('call endpoints', () => {
  test('[common-t717] a declared endpoint goes up once; one declared before the transport never does', async () => {
    config.load({ sources: [testTool.source({})] });
    const route = { area: 'http', tech: 'memory', role: 'server', method: 'GET' } as const;
    callEndpointTool.declare({ ...route, target: '/orders-api/orders/:orderId' });
    const central = testTool.transport();
    hub.use(central);
    callEndpointTool.declare({ ...route, target: '/orders-api/orders' });
    callEndpointTool.declare({ ...route, target: '/orders-api/orders' });
    const declared = (): string[] =>
      central.sent
        .filter((s) => s.channel === 'http.endpoint-declared')
        .map((s) => (s.data as { target: string }).target);
    testMatch.same(declared(), ['/orders-api/orders']);
    await hub.start();
    testMatch.same(declared(), ['/orders-api/orders']);
    testMatch.like(central.sent.findLast((s) => s.channel === 'http.endpoint-declared')?.data, {
      service: systemInfo.serviceName ?? 'unknown',
      pod: systemInfo.hostname,
      area: 'http',
      role: 'server',
      method: 'GET',
      kind: 'declared',
    });
    assert.equal(
      (
        central.sent.find((s) => s.channel === 'http.endpoint-declared')?.data as {
          serviceVersion?: string;
        }
      ).serviceVersion,
      systemInfo.version,
    );
    assert.equal(callEndpointTool.declared.length, 1);
  });

  test('[common-t718] the first call is observed; the refresh sends the declared and the used ones again', () => {
    const central = testTool.transport();
    hub.use(central);
    const client = {
      area: 'grpc',
      tech: 'grpc-js',
      role: 'client',
      target: 'orders.OrderService/GetOrder',
      remote: 'orders-service',
    } as const;
    const called = callEndpointTool.observer(client);
    called();
    called();
    const channels = (): string[] => central.sent.map((s) => s.channel);
    testMatch.same(channels(), ['grpc.endpoint-observed']);
    callEndpointTool.$testRefresh();
    testMatch.same(channels(), ['grpc.endpoint-observed', 'grpc.endpoint-observed']);
    callEndpointTool.$testRefresh();
    assert.equal(channels().length, 2);
    assert.ok(!Object.keys(central.sent[0]?.data ?? {}).includes('count'));
  });

  test('[common-t719] a transport that throws at once or returns no promise never fails the call', async () => {
    const broken: HookTransport = {
      send: () => {
        throw new Error('sync');
      },
      request: () => Promise.reject(new Error('no request')),
      consume: () => Promise.resolve(() => Promise.resolve()),
    };
    hub.use(broken);
    const route = { area: 'http', tech: 'memory', role: 'server', method: 'GET' } as const;
    assert.doesNotThrow(() => {
      callEndpointTool.declare({ ...route, target: '/broken-api/orders' });
    });
    await testTool.settle();
  });

  test('[common-t720] the memory keeps at most 10,000 endpoints; the rest is counted and logged', () => {
    const lines = logger.$testCapture();
    const route = {
      area: 'http',
      tech: 'node',
      role: 'client' as const,
      method: 'GET',
    };
    hub.use(testTool.transport());
    for (let index = 0; index < 10_050; index += 1) {
      callEndpointTool.declare({ ...route, target: `/orders-api/orders/${String(index)}` });
    }
    assert.equal(callEndpointTool.declared.length, 10_000);
    const full = lines.filter(
      (l) => l.message === 'endpoint memory is full; new endpoints are not remembered',
    );
    assert.equal(full.length, 1);
    testMatch.like(full[0]?.fields, { kept: 10_000, dropped: 1, area: 'http' });
  });

  test('[common-t2071] without a transport nothing is remembered, logged or timed', () => {
    vi.useFakeTimers();
    const lines = logger.$testCapture();
    const timers = vi.getTimerCount();
    const route = { area: 'http', tech: 'memory', role: 'server', method: 'GET' } as const;
    for (let index = 0; index < 10_050; index += 1) {
      callEndpointTool.declare({ ...route, target: `/orders-api/orders/${String(index)}` });
    }
    const called = callEndpointTool.observer({ ...route, target: '/orders-api/orders' });
    called();
    called();
    testMatch.same(callEndpointTool.declared, []);
    assert.equal(vi.getTimerCount(), timers);
    testMatch.same(
      lines.filter((l) => l.message.startsWith('endpoint memory is full')),
      [],
    );
  });

  test('[common-t2072] with a transport the refresh timer runs weekly; it ends with the hub and starts again with it', async () => {
    config.load({ sources: [testTool.source({})] });
    vi.useFakeTimers();
    const timers = vi.getTimerCount();
    const central = testTool.transport();
    hub.use(central);
    await hub.start();
    assert.equal(vi.getTimerCount(), timers);
    const route = { area: 'http', tech: 'memory', role: 'server', method: 'GET' } as const;
    callEndpointTool.declare({ ...route, target: '/orders-api/orders' });
    // The time limit of the report itself is gone once the transport took it.
    await vi.advanceTimersByTimeAsync(0);
    assert.equal(vi.getTimerCount(), timers + 1);
    const declared = (): number =>
      central.sent.filter((s) => s.channel === 'http.endpoint-declared').length;
    assert.equal(declared(), 1);
    await vi.advanceTimersByTimeAsync(7 * 24 * 60 * 60 * 1000);
    assert.equal(declared(), 2);
    await hub.stop();
    assert.equal(vi.getTimerCount(), timers);
    callEndpointTool.declare({ ...route, target: '/orders-api/orders/:orderId' });
    await vi.advanceTimersByTimeAsync(0);
    assert.equal(vi.getTimerCount(), timers);
    await hub.start();
    assert.equal(vi.getTimerCount(), timers + 1);
    assert.equal(callEndpointTool.declared.length, 2);
  });

  test('[common-t2327] reports that fail are sent again soon: one warning for all, a probe batch while the other side is down, one line when they went out', async () => {
    config.load({ sources: [testTool.source({})] });
    vi.useFakeTimers();
    const lines = logger.$testCapture();
    let isDown = true;
    let tries = 0;
    const taken: string[] = [];
    hub.use({
      send: (channel, data) => {
        tries += 1;
        if (isDown) {
          return Promise.reject(new Error('refused'));
        }
        taken.push(`${channel} ${(data as { target: string }).target}`);
        return Promise.resolve();
      },
      request: () => Promise.reject(new Error('no request')),
      consume: () => Promise.resolve(() => Promise.resolve()),
    });
    const route = { area: 'http', tech: 'memory', role: 'server', method: 'GET' } as const;
    for (let index = 0; index < 150; index += 1) {
      callEndpointTool.declare({ ...route, target: `/orders-api/${String(index)}` });
    }
    callEndpointTool.observer({ ...route, target: '/orders-api/0' })();
    await vi.advanceTimersByTimeAsync(1000);
    // The first try: one batch of a hundred as a probe, not all of them.
    assert.equal(tries, 151 + 100);
    await vi.advanceTimersByTimeAsync(60_000);
    const warnings = (): typeof lines =>
      lines.filter((l) => l.message === 'endpoints could not be reported; they are sent again');
    assert.equal(warnings().length, 1);
    testMatch.like(warnings()[0]?.fields, { area: 'calls', reports: 151 });
    assert.ok(tries < 151 + 100 * 9, String(tries));
    isDown = false;
    await vi.advanceTimersByTimeAsync(35_000);
    assert.equal(taken.length, 151);
    assert.equal(new Set(taken).size, 151);
    assert.ok(taken.includes('http.endpoint-observed /orders-api/0'));
    assert.equal(
      lines.filter((l) => l.message === 'the endpoints that could not be reported went out').length,
      1,
    );
    // Nothing is sent once more until the refresh.
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    assert.equal(taken.length, 151);
  });

  test('[common-t2334] reports refused for good never hold the others and are left to the refresh after twenty tries; a side that is down or wants a token is tried on', async () => {
    config.load({ sources: [testTool.source({})] });
    vi.useFakeTimers();
    const lines = logger.$testCapture();
    let isDown = true;
    let refusals = 0;
    let status = 422;
    const taken: string[] = [];
    hub.use({
      send: (_channel, data) => {
        const { target } = data as { target: string };
        if (isDown || target.startsWith('/bad')) {
          refusals += isDown ? 0 : 1;
          return Promise.reject(
            isDown ? new Error('refused') : new BaseError('refused', { status, $status: 502 }),
          );
        }
        taken.push(target);
        return Promise.resolve();
      },
      request: () => Promise.reject(new Error('no request')),
      consume: () => Promise.resolve(() => Promise.resolve()),
    });
    const route = { area: 'http', tech: 'memory', role: 'server', method: 'GET' } as const;
    // More refused ones than a batch holds, all before the good ones.
    for (let index = 0; index < 120; index += 1) {
      callEndpointTool.declare({ ...route, target: `/bad/${String(index)}` });
    }
    for (let index = 0; index < 130; index += 1) {
      callEndpointTool.declare({ ...route, target: `/orders-api/${String(index)}` });
    }
    await vi.advanceTimersByTimeAsync(0);
    isDown = false;
    await vi.advanceTimersByTimeAsync(120_000);
    assert.equal(new Set(taken).size, 130);
    assert.equal(taken.length, 130);
    // Only refused ones are left: they are tried twenty times, then no more.
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    const left = lines.filter((l) => l.message.startsWith('endpoints were refused again'));
    assert.ok(left.length > 0);
    const before = refusals;
    assert.ok(before <= 120 * 21, String(before));
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    assert.equal(refusals, before);
    // A side that is down is never given up, nor one that takes no token yet.
    status = 401;
    callEndpointTool.declare({ ...route, target: '/bad/token' });
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    assert.ok(refusals > before + 60, String(refusals));
  });

  test('[common-t2328] a transport that never settles counts as failed after HUB_CALL_TIMEOUT_MS; a hub that stops ends the tries', async () => {
    config.load({ sources: [testTool.source({ HUB_CALL_TIMEOUT_MS: '100' })] });
    vi.useFakeTimers();
    const timers = vi.getTimerCount();
    let tries = 0;
    hub.use({
      send: (channel) => {
        if (!channel.startsWith('http.endpoint-')) {
          return Promise.resolve();
        }
        tries += 1;
        return new Promise(() => undefined);
      },
      request: () => Promise.reject(new Error('no request')),
      consume: () => Promise.resolve(() => Promise.resolve()),
    });
    const route = { area: 'http', tech: 'memory', role: 'server', method: 'GET' } as const;
    callEndpointTool.declare({ ...route, target: '/orders-api/orders' });
    await vi.advanceTimersByTimeAsync(1200);
    assert.equal(tries, 2);
    await hub.start();
    await hub.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    assert.ok([2, 3].includes(tries), String(tries));
    assert.equal(vi.getTimerCount(), timers);
  });

  test('[common-t2073] a transport attached late takes what is declared and used from then on only', async () => {
    config.load({ sources: [testTool.source({})] });
    const route = { area: 'http', tech: 'memory', role: 'server', method: 'GET' } as const;
    callEndpointTool.declare({ ...route, target: '/orders-api/early' });
    const called = callEndpointTool.observer({ ...route, target: '/orders-api/orders' });
    called();
    const central = testTool.transport();
    hub.use(central);
    await hub.start();
    const endpoints = (): string[] =>
      central.sent
        .filter((s) => s.channel.startsWith('http.endpoint-'))
        .map((s) => `${s.channel} ${(s.data as { target: string }).target}`);
    testMatch.same(endpoints(), []);
    called();
    called();
    callEndpointTool.declare({ ...route, target: '/orders-api/late' });
    testMatch.same(endpoints(), [
      'http.endpoint-observed /orders-api/orders',
      'http.endpoint-declared /orders-api/late',
    ]);
    testMatch.same(
      callEndpointTool.declared.map((d) => d.target),
      ['/orders-api/late'],
    );
  });

  test('[common-t2076] a refresh that finds no transport any more forgets the endpoints and ends the timer', async () => {
    vi.useFakeTimers();
    const timers = vi.getTimerCount();
    hub.use(testTool.transport());
    const route = { area: 'http', tech: 'memory', role: 'server', method: 'GET' } as const;
    callEndpointTool.declare({ ...route, target: '/orders-api/orders' });
    // The time limit of the report itself is gone once the transport took it.
    await vi.advanceTimersByTimeAsync(0);
    assert.equal(vi.getTimerCount(), timers + 1);
    hub.$testReset();
    await vi.advanceTimersByTimeAsync(7 * 24 * 60 * 60 * 1000);
    testMatch.same(callEndpointTool.declared, []);
    assert.equal(vi.getTimerCount(), timers);
  });

  test('[common-t2077] endpoints declared before the transport are warned about once when it comes, never without one', () => {
    const lines = logger.$testCapture();
    const early = (): LogRecord[] =>
      lines.filter((l) => l.error?.code === 'leyyo.core.hub.endpoints.early');
    const route = { area: 'http', tech: 'memory', role: 'server', method: 'GET' } as const;
    callEndpointTool.declare({ ...route, target: '/orders-api/orders' });
    callEndpointTool.declare({ ...route, target: '/orders-api/orders/:orderId' });
    callEndpointTool.declare({
      ...route,
      area: 'grpc',
      role: 'client',
      target: 'orders.Orders/Get',
    });
    testMatch.same(callEndpointTool.declared, []);
    assert.equal(early().length, 0);
    const central = testTool.transport();
    hub.use(central, { areas: ['config'] });
    assert.equal(early().length, 0);
    hub.use(central);
    assert.equal(early().length, 1);
    testMatch.like(early()[0], { level: 'warn' });
    assert.match(early()[0]?.error?.message ?? '', /grpc client, http server/);
    callEndpointTool.declare({ ...route, target: '/orders-api/late' });
    hub.use(central, { areas: ['i18n'] });
    assert.equal(early().length, 1);
    testMatch.same(central.sent.filter((s) => s.channel.endsWith('.endpoint-declared')).length, 1);
  });

  test('[common-t2078] an area that can be read again declares its early endpoints when the transport comes', () => {
    const lines = logger.$testCapture();
    const route = { area: 'http', tech: 'memory', role: 'server', method: 'GET' } as const;
    const routes = [
      { ...route, target: '/orders-api/orders' },
      { ...route, target: '/orders-api/orders/:orderId' },
    ];
    let reads = 0;
    callEndpointTool.registerSource('http', 'server', () => {
      reads += 1;
      return routes;
    });
    for (const input of routes) {
      callEndpointTool.declare(input);
    }
    assert.equal(reads, 0);
    testMatch.same(callEndpointTool.declared, []);
    const central = testTool.transport();
    hub.use(central);
    assert.equal(reads, 1);
    testMatch.same(
      central.sent
        .filter((s) => s.channel === 'http.endpoint-declared')
        .map((s) => (s.data as { target: string }).target),
      ['/orders-api/orders', '/orders-api/orders/:orderId'],
    );
    testMatch.same(
      lines.filter((l) => l.error?.code === 'leyyo.core.hub.endpoints.early'),
      [],
    );
    hub.use(central, { areas: ['i18n'] });
    assert.equal(reads, 1);
  });
});

/** A topic source whose subscribe and stop fail while told to. */
class FlakyTopics implements HubTopics {
  readonly failSubscribe = new Set<string>();
  failStop = false;
  readonly live = new Map<string, readonly string[]>();
  subscribes = 0;

  subscribe(
    topics: readonly string[],
    _handler: (topic: string, key: string | undefined, data: unknown) => Promise<void>,
    options: { mode: string },
  ): Promise<() => Promise<void>> {
    this.subscribes += 1;
    if (this.failSubscribe.has(options.mode)) {
      return Promise.reject(new Error('broker down'));
    }
    this.live.set(options.mode, topics);
    return Promise.resolve(() => {
      if (this.failStop) {
        return Promise.reject(new Error('stop failed'));
      }
      this.live.delete(options.mode);
      return Promise.resolve();
    });
  }
}

describe('retries', () => {
  test('[common-t721] a failed subscribe fails only its mode and is tried again with a backoff', async () => {
    vi.useFakeTimers();
    const lines = logger.$testCapture();
    const topics = new FlakyTopics();
    topics.failSubscribe.add('broadcast');
    hub.useTopics(topics);
    hub.need('entity', 'velo.brand.lookup-changed', () => undefined);
    hub.need('entity', 'velo.brand.ref-changed', () => undefined, { mode: 'shared' });
    await hub.start();
    testMatch.same([...topics.live.keys()], ['shared']);
    const warned = (): unknown[] =>
      lines.filter((l) => l.message === 'the hub topics could not be subscribed');
    assert.ok(warned().length > 0);
    assert.equal(
      lines.every((l) => l.fields?.['mode'] === 'broadcast'),
      true,
    );
    // Nothing calls need() again: the timer alone tries the failed mode again.
    const before = topics.subscribes;
    await vi.advanceTimersByTimeAsync(1000);
    await hub.whenSynced();
    assert.equal(topics.subscribes, before + 1);
    topics.failSubscribe.clear();
    await vi.advanceTimersByTimeAsync(2000);
    await hub.whenSynced();
    testMatch.same([...topics.live.keys()].sort(), ['broadcast', 'shared']);
    testMatch.same(hub.topics, ['velo.brand.lookup-changed', 'velo.brand.ref-changed']);
    // Once it follows every need, nothing is tried again.
    await vi.advanceTimersByTimeAsync(60_000);
    assert.equal(topics.subscribes, before + 2);
  });

  test('[common-t722] a consumer whose stop fails is kept, tried again and stopped by hub.stop', async () => {
    vi.useFakeTimers();
    const topics = new FlakyTopics();
    hub.useTopics(topics);
    const stopNeed = hub.need('entity', 'velo.brand.lookup-changed', () => undefined);
    await hub.start();
    topics.failStop = true;
    stopNeed();
    await hub.whenSynced();
    testMatch.same(hub.topics, ['velo.brand.lookup-changed']);
    assert.equal(topics.live.has('broadcast'), true);
    topics.failStop = false;
    await hub.stop();
    assert.equal(topics.live.size, 0);
    testMatch.same(hub.topics, []);
    // Stopped: no retry is left behind.
    assert.equal(vi.getTimerCount(), 0);
  });

  test('[common-t723] a channel that could not be consumed at start is tried again until it is', async () => {
    vi.useFakeTimers();
    const lines = logger.$testCapture();
    const recording = testTool.transport();
    let failures = 2;
    const transport: HookTransport = {
      send: (channel, data) => recording.send(channel, data),
      request: (channel, data) => recording.request(channel, data),
      consume: (channel, handler, options) =>
        failures-- > 0
          ? Promise.reject(new Error('central app down'))
          : recording.consume(channel, handler, options),
    };
    const applied: unknown[] = [];
    hub.area({
      name: 'test-retry',
      channels: [
        {
          channel: 'test-retry.changed',
          mode: 'broadcast',
          apply: (data) => {
            applied.push(data);
          },
        },
      ],
    });
    hub.use(transport, { areas: ['test-retry'] });
    await hub.start();
    assert.equal(recording.handlers.has('test-retry.changed'), false);
    await vi.advanceTimersByTimeAsync(1000);
    assert.equal(recording.handlers.has('test-retry.changed'), false);
    await vi.advanceTimersByTimeAsync(2000);
    assert.equal(recording.handlers.has('test-retry.changed'), true);
    await recording.deliver('test-retry.changed', 7);
    testMatch.same(applied, [7]);
    assert.equal(
      lines.filter((l) => l.message === 'a hub channel could not be listened to').length,
      2,
    );
    await hub.stop();
    assert.equal(recording.handlers.has('test-retry.changed'), false);
  });

  test('[common-t2318] redeclare sends what an area has now; one that fails is tried again with the newest', async () => {
    vi.useFakeTimers();
    logger.$testCapture();
    const recording = testTool.transport();
    let isDown = false;
    const declared: unknown[] = [];
    let count = 0;
    hub.area({
      name: 'test-redeclare',
      declare: () => ({ count }),
    });
    await hub.redeclare('test-redeclare');
    hub.use(
      {
        ...recording,
        request: (channel, data) => recording.request(channel, data),
        consume: (channel, handler, options) => recording.consume(channel, handler, options),
        send: (channel, data) => {
          if (isDown) {
            return Promise.reject(new Error('central app down'));
          }
          if (channel === 'test-redeclare.declared') {
            declared.push((data as { count: number }).count);
          }
          return Promise.resolve();
        },
      },
      { areas: ['test-redeclare'] },
    );
    // Not started: the start declares it.
    await hub.redeclare('test-redeclare');
    testMatch.same(declared, []);
    await hub.start();
    count = 1;
    await hub.redeclare('test-redeclare');
    await hub.redeclare('no-such-area');
    testMatch.same(declared, [0, 1]);
    isDown = true;
    count = 2;
    await hub.redeclare('test-redeclare');
    isDown = false;
    count = 3;
    await vi.advanceTimersByTimeAsync(5_000);
    testMatch.same(declared, [0, 1, 3]);
    await hub.stop();
    await hub.redeclare('test-redeclare');
    testMatch.same(declared, [0, 1, 3]);
  });

  test('[common-t2319] sourced reads the endpoints of a role from their areas, without a transport; one that fails is left out', () => {
    const lines = logger.$testCapture();
    const endpoint = {
      area: 'test-sourced',
      tech: 'memory',
      role: 'server',
      target: '/orders',
      handler: 'OrderController.list',
    } as const;
    callEndpointTool.registerSource('test-sourced', 'server', () => [endpoint]);
    callEndpointTool.registerSource('test-sourced', 'client', () => [
      { ...endpoint, role: 'client' },
    ]);
    callEndpointTool.registerSource('test-sourced-broken', 'server', () => {
      throw new Error('broken');
    });
    testMatch.same(
      callEndpointTool.sourced('server').filter((e) => e.area.startsWith('test-sourced')),
      [endpoint],
    );
    testMatch.same(callEndpointTool.declared, []);
    assert.ok(lines.some((l) => l.fields?.['endpoints'] === 'test-sourced-broken server'));
    callEndpointTool.registerSource('test-sourced-broken', 'server', () => []);
  });

  test('[common-t2321] refresh takes the state of an area again and tells whether it was applied', async () => {
    logger.$testCapture();
    const recording = testTool.transport();
    let answer: () => Promise<unknown> = () => Promise.resolve({ value: 1 });
    let isOn = true;
    const applied: unknown[] = [];
    hub.area({
      name: 'test-refresh',
      resync: {
        channel: 'test-refresh.state',
        isOn: () => isOn,
        request: () => ({}),
        apply: (data) => {
          if ((data as { value: number }).value === 3) {
            throw new Error('wrong shape');
          }
          applied.push(data);
        },
      },
    });
    hub.use(
      {
        ...recording,
        send: (channel, data) => recording.send(channel, data),
        consume: (channel, handler, options) => recording.consume(channel, handler, options),
        request: <R>() => answer() as Promise<R>,
      },
      { areas: ['test-refresh'] },
    );
    assert.equal(await hub.refresh('test-refresh'), false);
    await hub.start();
    answer = () => Promise.resolve({ value: 2 });
    assert.equal(await hub.refresh('test-refresh'), true);
    testMatch.same(applied, [{ value: 1 }, { value: 2 }]);
    answer = () => Promise.resolve({ value: 3 });
    assert.equal(await hub.refresh('test-refresh'), false);
    answer = () => Promise.reject(new Error('central app down'));
    assert.equal(await hub.refresh('test-refresh'), false);
    assert.equal(await hub.refresh('no-such-area'), false);
    answer = () => Promise.resolve({ value: 2 });
    isOn = false;
    assert.equal(await hub.refresh('test-refresh'), false);
    isOn = true;
    await hub.stop();
    assert.equal(await hub.refresh('test-refresh'), false);
  });

  test('[common-t2322] an area that hears a signed channel in both modes gets a message in each, a replay in none', async () => {
    logger.$testCapture();
    const keys = { current: 'k'.repeat(32) };
    const heard: string[] = [];
    const handlers: ((data: unknown) => Promise<void>)[] = [];
    hub.area({
      name: 'test-both',
      signingKeys: () => keys,
      channels: (['broadcast', 'shared'] as const).map((mode) => ({
        channel: 'test-both.changed',
        mode,
        apply: () => {
          heard.push(mode);
        },
      })),
    });
    const recording = testTool.transport();
    hub.use(
      {
        ...recording,
        send: (channel, data) => recording.send(channel, data),
        request: (channel, data) => recording.request(channel, data),
        consume: (_channel, handler) => {
          handlers.push(async (data) => {
            await handler(data);
          });
          return Promise.resolve(() => Promise.resolve());
        },
      },
      { areas: ['test-both'] },
    );
    await hub.start();
    const message = await hubSigning.sign('test-both.changed', { a: 1 }, keys);
    for (const handler of [...handlers, ...handlers]) {
      await handler(message);
    }
    testMatch.same(heard, ['broadcast', 'shared']);
    await hub.stop();
  });

  test('[common-t724] hub.stop ends the retries of the channels', async () => {
    vi.useFakeTimers();
    let consumes = 0;
    hub.area({
      name: 'test-retry-stop',
      channels: [{ channel: 'test-retry-stop.changed', mode: 'broadcast', apply: () => undefined }],
    });
    hub.use(
      {
        send: () => Promise.resolve(),
        request: () => Promise.reject(new Error('no request')),
        consume: () => {
          consumes += 1;
          return Promise.reject(new Error('central app down'));
        },
      },
      { areas: ['test-retry-stop'] },
    );
    await hub.start();
    await hub.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    assert.equal(consumes, 1);
  });

  test('[common-t725] a transport that never answers cannot hold the start; a late consumer is stopped', async () => {
    vi.useFakeTimers();
    const lines = logger.$testCapture();
    const recording = testTool.transport();
    let lateStops = 0;
    let answerLate: ((stop: () => Promise<void>) => void) | undefined;
    const never = new Promise<never>(() => undefined);
    const transport: HookTransport = {
      send: () => never,
      request: () => never,
      consume: (channel, handler, options) => {
        if (answerLate === undefined) {
          return new Promise((resolve) => {
            answerLate = resolve;
          });
        }
        return recording.consume(channel, handler, options);
      },
    };
    hub.area({
      name: 'test-hang',
      declare: () => ({ service: 'orders' }),
      channels: [{ channel: 'test-hang.changed', mode: 'broadcast', apply: () => undefined }],
      resync: {
        channel: 'test-hang.state',
        isOn: () => true,
        request: () => ({}),
        apply: () => undefined,
      },
    });
    hub.use(transport, { areas: ['test-hang'] });
    let isStarted = false;
    const starting = hub.start().then(() => {
      isStarted = true;
    });
    // Consume, request and send: 10 seconds each by default (HUB_CALL_TIMEOUT_MS).
    await vi.advanceTimersByTimeAsync(30_000);
    await starting;
    assert.equal(isStarted, true);
    const timedOut = (message: string): LogRecord | undefined =>
      lines.find((l) => l.message === message && l.error?.name === 'leyyo.core.HubTimeoutError');
    testMatch.like(timedOut('a hub channel could not be listened to')?.error?.params, {
      step: 'consume',
      area: 'test-hang',
      channel: 'test-hang.changed',
      timeoutMs: 10_000,
    });
    // The channel is tried again a second after the start.
    await vi.advanceTimersByTimeAsync(1000);
    testMatch.like(timedOut('the hub state could not be taken at start')?.error?.params, {
      step: 'request',
      channel: 'test-hang.state',
    });
    testMatch.like(timedOut('a hub declaration could not be sent')?.error?.params, {
      step: 'send',
      channel: 'test-hang.declared',
    });
    // The background try consumed the channel; the first consume answering now is stopped.
    assert.equal(recording.handlers.has('test-hang.changed'), true);
    answerLate?.(() => {
      lateStops += 1;
      return Promise.resolve();
    });
    await vi.advanceTimersByTimeAsync(0);
    assert.equal(lateStops, 1);
    assert.ok(
      lines.some(
        (l) => l.message === 'a hub call answered after its time limit; what it opened is stopped',
      ),
    );
  });

  test('[common-t2171] a state and a declaration the hub did not take at start are tried again', async () => {
    vi.useFakeTimers();
    const lines = logger.$testCapture();
    const transport = testTool.transport();
    const applied: unknown[] = [];
    let isDown = true;
    let requests = 0;
    const flaky: HookTransport = {
      send: (channel, data) =>
        isDown ? Promise.reject(new Error('down')) : transport.send(channel, data),
      request: (channel, data) => {
        requests += 1;
        transport.answer = isDown ? new Error('down') : { paused: ['orders'] };
        return transport.request(channel, data);
      },
      consume: (channel, handler, options) => transport.consume(channel, handler, options),
    };
    hub.area({
      name: 'test-late',
      declare: () => ({ readers: ['orders'] }),
      resync: {
        channel: 'test-late.state',
        isOn: () => true,
        request: () => ({}),
        apply: (state) => {
          applied.push(state);
        },
      },
    });
    hub.use(flaky, { areas: ['test-late'] });
    await hub.start();
    testMatch.same(applied, []);
    await vi.advanceTimersByTimeAsync(5000);
    assert.ok(requests > 1);
    // Told once: the tries after the start are quiet.
    assert.equal(
      lines.filter((l) => l.level === 'warn' && l.message.startsWith('the hub state')).length,
      1,
    );
    isDown = false;
    await vi.advanceTimersByTimeAsync(60_000);
    testMatch.same(applied, [{ paused: ['orders'] }]);
    testMatch.same(
      transport.sent.map((e) => e.channel),
      ['test-late.declared'],
    );
    // Nothing is left to try.
    const before = requests;
    await vi.advanceTimersByTimeAsync(120_000);
    assert.equal(requests, before);
  });

  test('[common-t2177] a stop during the start leaves no channel of a later area listened to', async () => {
    const transport = testTool.transport();
    const consumed: string[] = [];
    let letGo: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => {
      letGo = resolve;
    });
    const held: HookTransport = {
      send: (channel, data) => transport.send(channel, data),
      request: (channel, data) => transport.request(channel, data),
      consume: async (channel, handler, options) => {
        consumed.push(channel);
        await slow;
        return transport.consume(channel, handler, options);
      },
    };
    for (const name of ['test-first', 'test-second']) {
      hub.area({
        name,
        channels: [{ channel: `${name}.changed`, mode: 'broadcast', apply: () => undefined }],
      });
    }
    hub.use(held, { areas: ['test-first', 'test-second'] });
    const starting = hub.start();
    await vi.waitFor(() => {
      assert.equal(consumed.length, 1);
    });
    const stopping = hub.stop();
    letGo();
    await Promise.all([starting, stopping]);
    testMatch.same(consumed, ['test-first.changed']);
    assert.equal(transport.handlers.size, 0);
  });

  test('[common-t726] a subscribe that never answers is given up at HUB_CALL_TIMEOUT_MS and tried again', async () => {
    vi.useFakeTimers();
    config.load({ sources: [testTool.source({ HUB_CALL_TIMEOUT_MS: '20' })] });
    onTestFinished(() => {
      config.$testReset();
    });
    const lines = logger.$testCapture();
    let subscribes = 0;
    hub.useTopics({
      subscribe: () => {
        subscribes += 1;
        return subscribes === 1
          ? new Promise<never>(() => undefined)
          : Promise.resolve(() => Promise.resolve());
      },
    });
    hub.need('entity', 'velo.brand.lookup-changed', () => undefined);
    await hub.whenSynced();
    const starting = hub.start();
    await vi.advanceTimersByTimeAsync(20);
    await starting;
    const warned = lines.find((l) => l.message === 'the hub topics could not be subscribed');
    testMatch.like(warned?.error, {
      name: 'leyyo.core.HubTimeoutError',
      params: { step: 'subscribe' },
    });
    testMatch.same(hub.topics, []);
    // The retry waits a second.
    await vi.advanceTimersByTimeAsync(1000);
    await hub.whenSynced();
    testMatch.same(hub.topics, ['velo.brand.lookup-changed']);
  });
});

describe('signed messages', () => {
  const KEY = 'k'.repeat(32);
  const OLD = 'o'.repeat(40);
  const AREA_KEY = 'a'.repeat(48);

  afterEach(() => {
    config.$testReset();
  });

  /** An area that records what it applies, on a transport of its own. */
  const areaOf = (
    name: string,
    signingKey?: string,
  ): { applied: unknown[]; transport: ReturnType<typeof testTool.transport> } => {
    const applied: unknown[] = [];
    const transport = testTool.transport();
    hub.area({
      name,
      channels: [
        {
          channel: `${name}.changed`,
          mode: 'broadcast',
          apply: (data) => {
            applied.push(data);
          },
        },
      ],
      ...(signingKey === undefined ? {} : { signingKeys: () => ({ current: signingKey }) }),
    });
    hub.use(transport, { areas: [name] });
    return { applied, transport };
  };

  /** Leaves the process without DEPLOY_ENV and NODE_ENV for one test; Vitest sets NODE_ENV=test. */
  const unstate = (): void => {
    const saved = { DEPLOY_ENV: process.env['DEPLOY_ENV'], NODE_ENV: process.env['NODE_ENV'] };
    onTestFinished(() => {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) {
          Reflect.deleteProperty(process.env, key);
        } else {
          process.env[key] = value;
        }
      }
    });
    Reflect.deleteProperty(process.env, 'DEPLOY_ENV');
    Reflect.deleteProperty(process.env, 'NODE_ENV');
  };

  test('[common-t727] with HUB_SIGNING_KEY an unsigned message is dropped, a signed one applied without its signature', async () => {
    config.load({ sources: [testTool.source({ HUB_SIGNING_KEY: KEY, IS_LOCAL: 'true' }, 'env')] });
    const lines = logger.$testCapture();
    const { applied, transport } = areaOf('sig-a');
    await hub.start();
    await transport.deliver('sig-a.changed', { levels: { '*': 'silent' }, version: 1 });
    testMatch.same(applied, []);
    assert.equal(
      lines.some(
        (l) =>
          l.message === 'a hub message without a valid signature is dropped' &&
          l.fields?.['reason'] === 'unsigned',
      ),
      true,
    );
    await transport.deliver(
      'sig-a.changed',
      await hubSigning.sign('sig-a.changed', { version: 2, on: ['x'] }),
    );
    testMatch.same(applied, [{ version: 2, on: ['x'] }]);
  });

  test('[common-t728] a changed payload, another channel, an old signature and a replay are dropped', async () => {
    config.load({ sources: [testTool.source({ HUB_SIGNING_KEY: KEY, IS_LOCAL: 'true' }, 'env')] });
    const { applied, transport } = areaOf('sig-b');
    await hub.start();
    const signed = await hubSigning.sign('sig-b.changed', { version: 1, on: ['a'] });
    await transport.deliver('sig-b.changed', { ...signed, on: ['*'] });
    await transport.deliver(
      'sig-b.changed',
      await hubSigning.sign('sig-other.changed', { version: 1, on: ['a'] }),
    );
    await transport.deliver(
      'sig-b.changed',
      await hubSigning.sign('sig-b.changed', { version: 1 }, undefined, Date.now() - 301_000),
    );
    await transport.deliver(
      'sig-b.changed',
      await hubSigning.sign('sig-b.changed', { version: 1 }, { current: 'z'.repeat(32) }),
    );
    testMatch.same(applied, []);
    await transport.deliver('sig-b.changed', signed);
    await transport.deliver('sig-b.changed', signed);
    testMatch.same(applied, [{ version: 1, on: ['a'] }]);
  });

  test('[common-t729] the previous key is taken while a rotation runs; an area key replaces the default', async () => {
    config.load({
      sources: [
        testTool.source(
          { HUB_SIGNING_KEY: KEY, HUB_PREVIOUS_SIGNING_KEY: OLD, IS_LOCAL: 'true' },
          'env',
        ),
      ],
    });
    const plain = areaOf('sig-c');
    const own = areaOf('sig-d', AREA_KEY);
    await hub.start();
    await plain.transport.deliver(
      'sig-c.changed',
      await hubSigning.sign('sig-c.changed', { version: 1 }, { current: OLD }),
    );
    testMatch.same(plain.applied, [{ version: 1 }]);
    await own.transport.deliver(
      'sig-d.changed',
      await hubSigning.sign('sig-d.changed', { version: 1 }),
    );
    testMatch.same(own.applied, []);
    await own.transport.deliver(
      'sig-d.changed',
      await hubSigning.sign('sig-d.changed', { version: 2 }, { current: AREA_KEY }),
    );
    testMatch.same(own.applied, [{ version: 2 }]);
  });

  test('[common-t730] a key under 32 bytes stops the start', async () => {
    config.load({ sources: [testTool.source({ HUB_SIGNING_KEY: 'short' }, 'env')] });
    areaOf('sig-e');
    await assert.rejects(hub.start(), DeveloperError);
  });

  test('[common-t731] without a key messages are taken as they come, with one warning outside local runs', async () => {
    config.load({ sources: [testTool.source({}, 'env')] });
    const lines = logger.$testCapture();
    const { applied, transport } = areaOf('sig-f');
    await hub.start();
    await transport.deliver('sig-f.changed', { version: 1 });
    testMatch.same(applied, [{ version: 1 }]);
    assert.equal(lines.filter((l) => l.error?.code === 'leyyo.core.hub.signature.none').length, 1);
  });

  test('[common-t1537] without a key the start stops in production; staging and a local run only warn', async () => {
    config.load({ sources: [testTool.source({ DEPLOY_ENV: 'production' }, 'env')] });
    areaOf('sig-p');
    const error = await testTool.rejectionOf(hub.start());
    assert.ok(error instanceof DeveloperError);
    assert.equal(error.code, 'leyyo.core.hub.signature.required');
    await hub.stop();
    // A key to check them lets production start.
    config.$testReset();
    config.load({
      sources: [testTool.source({ DEPLOY_ENV: 'production', HUB_SIGNING_KEY: KEY }, 'env')],
    });
    await hub.start();
    await hub.stop();
    const lines = logger.$testCapture();
    for (const values of [
      { DEPLOY_ENV: 'staging' },
      { DEPLOY_ENV: 'production', IS_LOCAL: 'true' },
    ]) {
      config.$testReset();
      config.load({ sources: [testTool.source(values, 'env')] });
      await hub.start();
      await hub.stop();
    }
    assert.equal(lines.filter((l) => l.error?.code === 'leyyo.core.hub.signature.none').length, 1);
  });

  test('[common-t732] the answer of a resync is checked too', async () => {
    config.load({ sources: [testTool.source({ HUB_SIGNING_KEY: KEY, IS_LOCAL: 'true' }, 'env')] });
    const answers: unknown[] = [];
    const transport = testTool.transport();
    hub.area({
      name: 'sig-g',
      resync: {
        channel: 'sig-g.state',
        isOn: () => true,
        request: () => ({}),
        apply: (answer) => {
          answers.push(answer);
        },
      },
    });
    hub.use(transport, { areas: ['sig-g'] });
    transport.answer = { version: 3 };
    await hub.start();
    testMatch.same(answers, []);
    await hub.stop();
    transport.answer = await hubSigning.sign('sig-g.state', { version: 4 });
    await hub.start();
    testMatch.same(answers, [{ version: 4 }]);
  });

  test('[common-t733] what a service sends up is signed with HUB_REPORT_KEY, never HUB_SIGNING_KEY; without it it goes unsigned', async () => {
    const REPORT = 'r'.repeat(40);
    const declaredOf = async (name: string, values: Record<string, string>): Promise<unknown> => {
      config.load({ sources: [testTool.source({ IS_LOCAL: 'true', ...values }, 'env')] });
      const transport = testTool.transport();
      hub.area({ name, declare: () => ({ readers: ['x'] }) });
      hub.use(transport, { areas: [name] });
      await hub.start();
      await hub.stop();
      hub.$testReset();
      config.$testReset();
      return transport.sent.find((e) => e.channel === `${name}.declared`)?.data;
    };
    const signed = await declaredOf('sig-h', { HUB_SIGNING_KEY: KEY, HUB_REPORT_KEY: REPORT });
    testMatch.like(signed, {
      readers: ['x'],
      $signature: { keyId: await hubSigning.keyIdOf(REPORT) },
    });
    config.load({ sources: [testTool.source({ HUB_REPORT_KEY: REPORT }, 'env')] });
    testMatch.like(await hubSigning.openReport('sig-h.declared', signed), {
      ok: true,
      isSigned: true,
    });
    testMatch.like(await hubSigning.openReport('sig-h.declared', { readers: ['x'] }), {
      ok: false,
      reason: 'unsigned',
    });
    config.$testReset();
    const unsigned = await declaredOf('sig-i', { HUB_SIGNING_KEY: KEY });
    // The version of the service goes up when it is known (`npm test` gives `npm_package_version`).
    testMatch.same(unsigned, {
      readers: ['x'],
      ...(systemInfo.version === undefined ? {} : { serviceVersion: systemInfo.version }),
    });
  });

  test('[common-t734] an Ed25519 pair: the central application signs with the private key, a service checks with the public key only', async () => {
    const pair = generateKeyPairSync('ed25519');
    const privatePem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' });
    const publicPem = pair.publicKey.export({ type: 'spki', format: 'pem' });
    const signed = await hubSigning.sign(
      'sig-j.changed',
      { version: 1, on: ['a'] },
      { current: privatePem },
    );
    testMatch.like(signed, { $signature: { keyId: await hubSigning.keyIdOf(publicPem) } });
    assert.equal(await hubSigning.keyIdOf(privatePem), await hubSigning.keyIdOf(publicPem));
    config.load({
      sources: [testTool.source({ HUB_VERIFY_KEY: publicPem, IS_LOCAL: 'true' }, 'env')],
    });
    const { applied, transport } = areaOf('sig-j');
    await hub.start();
    await transport.deliver('sig-j.changed', { ...signed, on: ['*'] });
    await transport.deliver(
      'sig-j.changed',
      await hubSigning.sign('sig-j.changed', { version: 1 }, { current: KEY }),
    );
    // A shared key's MAC under the pair's id is no downgrade either.
    await transport.deliver('sig-j.changed', {
      version: 1,
      on: ['a'],
      $signature: { keyId: signed.$signature.keyId, at: signed.$signature.at, mac: 'x' },
    });
    testMatch.same(applied, []);
    await transport.deliver('sig-j.changed', signed);
    await transport.deliver('sig-j.changed', signed);
    testMatch.same(applied, [{ version: 1, on: ['a'] }]);
    await assert.rejects(
      hubSigning.sign('sig-j.changed', { version: 2 }, { current: publicPem }),
      testMatch.error({ code: 'leyyo.core.hub.public-signing-key' }),
    );
  });

  test('[common-t735] a PEM with escaped line breaks is read; a PEM that is not Ed25519 stops the start', async () => {
    const pair = generateKeyPairSync('ed25519');
    const escaped = pair.privateKey
      .export({ type: 'pkcs8', format: 'pem' })
      .replaceAll('\n', '\\n');
    config.load({
      sources: [testTool.source({ HUB_SIGNING_KEY: escaped, IS_LOCAL: 'true' }, 'env')],
    });
    const { applied, transport } = areaOf('sig-k');
    await hub.start();
    await transport.deliver(
      'sig-k.changed',
      await hubSigning.sign('sig-k.changed', { version: 1 }),
    );
    testMatch.same(applied, [{ version: 1 }]);
    await hub.stop();
    hub.$testReset();
    config.$testReset();
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({
      type: 'spki',
      format: 'pem',
    });
    config.load({ sources: [testTool.source({ HUB_VERIFY_KEY: rsa }, 'env')] });
    areaOf('sig-l');
    await assert.rejects(
      hub.start(),
      testMatch.error({ code: 'leyyo.core.hub.signing-key-invalid' }),
    );
  });

  test('[common-t736] a shared key for commands is warned about outside local runs; a public key is not', async () => {
    const publicPem = generateKeyPairSync('ed25519').publicKey.export({
      type: 'spki',
      format: 'pem',
    });
    const warningsOf = async (values: Record<string, string>): Promise<number> => {
      config.load({ sources: [testTool.source(values, 'env')] });
      const lines = logger.$testCapture();
      areaOf(`sig-m${String(Object.keys(values).length)}`);
      await hub.start();
      await hub.stop();
      hub.$testReset();
      config.$testReset();
      return lines.filter((l) => l.error?.code === 'leyyo.core.hub.signature.shared').length;
    };
    assert.equal(await warningsOf({ HUB_SIGNING_KEY: KEY }), 1);
    assert.equal(await warningsOf({ HUB_SIGNING_KEY: KEY, HUB_VERIFY_KEY: publicPem }), 0);
  });

  test('[common-t1632] an unstated environment is production: without a key the hub does not start', async () => {
    unstate();
    config.load({ sources: [testTool.source({}, 'env')] });
    assert.equal(hubSigning.isKeyRequired, true);
    areaOf('sig-u');
    await assert.rejects(
      hub.start(),
      testMatch.error({ code: 'leyyo.core.hub.signature.required' }),
    );
    await hub.stop();
    // A local run, or a stated development, takes them with the warning.
    for (const values of [{ IS_LOCAL: 'true' }, { DEPLOY_ENV: 'development' }]) {
      config.$testReset();
      config.load({ sources: [testTool.source(values, 'env')] });
      assert.equal(hubSigning.isKeyRequired, false);
    }
    await hub.start();
  });

  test('[common-t1634] in production a command without a key is refused; a report and a relay still open it', async () => {
    config.load({ sources: [testTool.source({ DEPLOY_ENV: 'production' }, 'env')] });
    testMatch.like(await hubSigning.openCommand('sig-v.changed', { version: 1 }, {}), {
      ok: false,
      reason: 'unsigned',
    });
    // `open` stays as it was: what services send up, and a relay that takes unsigned messages on
    // purpose, decide for themselves.
    testMatch.like(await hubSigning.open('sig-v.changed', { version: 1 }, {}), {
      ok: true,
      isSigned: false,
    });
    // With a key the command is checked as before.
    testMatch.like(
      await hubSigning.openCommand(
        'sig-v.changed',
        await hubSigning.sign('sig-v.changed', { version: 2 }, { current: KEY }),
        { current: KEY },
      ),
      { ok: true, isSigned: true },
    );
    for (const values of [
      { DEPLOY_ENV: 'staging' },
      { DEPLOY_ENV: 'production', IS_LOCAL: 'true' },
    ]) {
      config.$testReset();
      config.load({ sources: [testTool.source(values, 'env')] });
      testMatch.like(await hubSigning.openCommand('sig-v.changed', { version: 3 }, {}), {
        ok: true,
        isSigned: false,
      });
    }
  });

  test('[common-t1635] a signature written another way is still a replay', async () => {
    const pair = generateKeyPairSync('ed25519');
    const privatePem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' });
    const publicPem = pair.publicKey.export({ type: 'spki', format: 'pem' });
    const signed = await hubSigning.sign(
      'sig-w.changed',
      { version: 1, on: ['a'] },
      { current: privatePem },
    );
    const sig = (signed.$signature as { sig: string }).sig;
    const keys = { current: publicPem };
    testMatch.like(await hubSigning.open('sig-w.changed', signed, keys), { ok: true });
    for (const rewritten of [
      `${sig}=`,
      `${sig}.`,
      ` ${sig}`,
      sig.replaceAll('-', '+').replaceAll('_', '/'),
    ]) {
      testMatch.like(
        await hubSigning.open(
          'sig-w.changed',
          {
            ...signed,
            $signature: { ...signed.$signature, sig: rewritten },
          },
          keys,
        ),
        { ok: false, reason: 'replayed' },
      );
    }
    // A shared key: the same message again is a replay, a changed MAC never passes.
    const mac = await hubSigning.sign('sig-w.changed', { version: 2 }, { current: KEY });
    testMatch.like(await hubSigning.open('sig-w.changed', mac, { current: KEY }), { ok: true });
    testMatch.like(await hubSigning.open('sig-w.changed', mac, { current: KEY }), {
      ok: false,
      reason: 'replayed',
    });
  });
});
