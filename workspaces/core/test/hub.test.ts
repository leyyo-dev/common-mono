import { afterEach, describe, expect, it } from 'vitest';
import {
  BaseError,
  callEndpointTool,
  config,
  ErrorDef,
  errorHub,
  DeveloperError,
  hub,
  messagingCommandTool,
  type MessagingReaderCommand,
  systemInfo,
  testResets,
  type ConfigSource,
  type HookTransport,
  type HubTopics,
} from '@leyyo/core';

const source = (values: Record<string, string>): ConfigSource => ({
  name: 'test',
  keys: () => Object.keys(values),
  get: (key) => values[key],
});

/** A transport in memory: what was sent, what was asked, and the channels listened to. */
class FakeTransport implements HookTransport {
  readonly sent: { channel: string; data: object }[] = [];
  readonly asked: string[] = [];
  readonly handlers = new Map<string, (data: unknown) => Promise<void>>();
  readonly modes = new Map<string, string | undefined>();
  answer: unknown = undefined;

  send(channel: string, data: object): Promise<void> {
    this.sent.push({ channel, data });
    return Promise.resolve();
  }

  request<R>(channel: string): Promise<R> {
    this.asked.push(channel);
    return this.answer instanceof Error
      ? Promise.reject(this.answer)
      : Promise.resolve(this.answer as R);
  }

  consume(
    channel: string,
    handler: (data: unknown) => Promise<void>,
    options?: { mode?: 'shared' | 'broadcast' },
  ): Promise<() => Promise<void>> {
    this.handlers.set(channel, handler);
    this.modes.set(channel, options?.mode);
    return Promise.resolve(() => {
      this.handlers.delete(channel);
      return Promise.resolve();
    });
  }
}

afterEach(async () => {
  await hub.stop();
  await testResets.$testRun();
});

describe('[42.1] the hub', () => {
  it('[42.1.1] without a transport nothing starts; a second transport is refused', async () => {
    await hub.start();
    const transport = new FakeTransport();
    hub.use(transport);
    expect(() => {
      hub.use(new FakeTransport());
    }).toThrow(DeveloperError);
    expect(() => {
      hub.area({ name: 'errors' });
    }).toThrow(DeveloperError);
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

describe('[42.2] domain topics', () => {
  it('[42.2.1] a topic needed twice is one subscription; it stops with the last need', async () => {
    const topics = new FakeTopics();
    hub.useTopics(topics);
    const heard: string[] = [];
    // Needed before the start: subscribed when the hub starts.
    const stopA = hub.need('i18n', 'com.acme.order-status.i18n-catalog-changed', (d) => {
      heard.push(`a:${String(d)}`);
    });
    const stopB = hub.need('i18n', 'com.acme.order-status.i18n-catalog-changed', (d) => {
      heard.push(`b:${String(d)}`);
    });
    expect(topics.subscriptions).toEqual([]);
    await hub.start();
    expect(hub.topics).toEqual(['com.acme.order-status.i18n-catalog-changed']);
    await topics.publish('com.acme.order-status.i18n-catalog-changed', 'x');
    const stopC = hub.need('entity', 'com.acme.brand.pair-changed', () => {
      throw new Error('broken listener');
    });
    await hub.whenSynced();
    expect(hub.topics).toEqual([
      'com.acme.brand.pair-changed',
      'com.acme.order-status.i18n-catalog-changed',
    ]);
    await topics.publish('com.acme.brand.pair-changed', 'y');
    stopA();
    stopA();
    await hub.whenSynced();
    await topics.publish('com.acme.order-status.i18n-catalog-changed', 'z');
    stopB();
    stopC();
    await hub.whenSynced();
    expect(hub.topics).toEqual([]);
    expect(heard).toEqual(['a:x', 'b:x', 'b:z']);
    expect(topics.subscriptions).toHaveLength(2);
  });

  it('[42.2.2] without useTopics needs are kept and nothing is heard', async () => {
    const stop = hub.need('entity', 'com.acme.brand.pair-changed', () => undefined);
    await hub.start();
    expect(hub.topics).toEqual([]);
    stop();
    expect(() => {
      hub.useTopics(new FakeTopics());
      hub.useTopics(new FakeTopics());
    }).toThrow(DeveloperError);
  });
});

describe('[42.3] areas on their own', () => {
  it('[42.3.1] an area takes its own transport and topic source, the others the default', async () => {
    config.load({ sources: [source({})] });
    const central = new FakeTransport();
    const own = new FakeTransport();
    hub.use(central);
    hub.use(own, { areas: ['errors'] });
    expect(hub.transportOf('errors')).toBe(own);
    expect(hub.transportOf('config')).toBe(central);
    expect(() => {
      hub.use(new FakeTransport(), { areas: ['errors'] });
    }).toThrow(DeveloperError);
    const pairs = new FakeTopics();
    const texts = new FakeTopics();
    hub.useTopics(pairs);
    hub.useTopics(texts, { areas: ['i18n'] });
    const heard: string[] = [];
    hub.need('entity', 'com.acme.brand.pair-changed', (d) => {
      heard.push(`pair:${String(d)}`);
    });
    hub.need('i18n', 'com.acme.brand.i18n-catalog-changed', (d) => {
      heard.push(`text:${String(d)}`);
    });
    await hub.start();
    expect(own.asked).toEqual(['errors.watched']);
    expect(central.asked).toEqual([]);
    expect(pairs.subscriptions).toEqual([['com.acme.brand.pair-changed']]);
    expect(texts.subscriptions).toEqual([['com.acme.brand.i18n-catalog-changed']]);
    await pairs.publish('com.acme.brand.pair-changed', 1);
    await texts.publish('com.acme.brand.i18n-catalog-changed', 2);
    expect(heard).toEqual(['pair:1', 'text:2']);
    expect(hub.topics).toEqual([
      'com.acme.brand.i18n-catalog-changed',
      'com.acme.brand.pair-changed',
    ]);
  });
});

describe('[42.4] shared needs', () => {
  it('[42.4.1] a shared need has a consumer of its own and its failures fail the message', async () => {
    const topics = new FakeTopics();
    hub.useTopics(topics);
    hub.need('entity', 'com.acme.brand.pair-changed', () => {
      throw new Error('cache gone');
    });
    hub.need(
      'entity',
      'com.acme.brand.portion-changed',
      () => {
        throw new Error('database down');
      },
      { mode: 'shared' },
    );
    await hub.start();
    expect([...topics.modes].sort()).toEqual(['broadcast', 'shared']);
    await expect(
      topics.handlers.get('broadcast')?.('com.acme.brand.pair-changed', undefined, {}),
    ).resolves.toBeUndefined();
    await expect(
      topics.handlers.get('shared')?.('com.acme.brand.portion-changed', undefined, {}),
    ).rejects.toThrow('database down');
  });
});

describe('[42.5] reader commands', () => {
  it('[42.5.1] pauses hold only where MESSAGING_COMMANDS names the area, come again at start and are lifted by a resume', async () => {
    const calls: string[] = [];
    const control = {
      pause: (c: MessagingReaderCommand) => void calls.push(`pause ${c.target ?? '*'}`),
      resume: (c: MessagingReaderCommand) => void calls.push(`resume ${c.target ?? '*'}`),
    };
    messagingCommandTool.register('testq', control);
    messagingCommandTool.register('testoff', control);
    config.load({
      sources: [source({ LOG_SHOULD_FETCH_ON_START: 'false', MESSAGING_COMMANDS: 'testq' })],
    });
    const central = new FakeTransport();
    central.answer = { readers: [{ source: 'main', target: 'jobs.a' }] };
    hub.use(central);
    await hub.start();
    expect([...central.handlers.keys()].filter((c) => c.startsWith('test'))).toEqual([
      'testq.pause-reader',
      'testq.resume-reader',
    ]);
    expect(central.modes.get('testq.pause-reader')).toBe('broadcast');
    expect(central.asked).toContain('testq.paused-readers');
    expect(central.asked).not.toContain('testoff.paused-readers');
    const pause = central.handlers.get('testq.pause-reader');
    const resume = central.handlers.get('testq.resume-reader');
    await pause?.({ source: 'main', target: 'jobs.b', reason: 'downstream is down', by: 'ops' });
    await pause?.({ service: 'another-service', target: 'jobs.c' });
    await pause?.({ target: 7 });
    const reader = { source: 'main', target: 'jobs.b' };
    expect(messagingCommandTool.pauseOf('testq', reader)?.reason).toBe('downstream is down');
    expect(messagingCommandTool.matches({ pod: 'another-pod' }, reader)).toBe(false);
    expect(
      messagingCommandTool.matches({ service: systemInfo.serviceName ?? 'unknown' }, reader),
    ).toBe(true);
    await resume?.({ target: 'jobs.b' });
    expect(messagingCommandTool.pauseOf('testq', reader)).toBeUndefined();
    expect(
      messagingCommandTool.pauseOf('testq', { source: 'main', target: 'jobs.a' }),
    ).toBeDefined();
    expect(calls).toEqual(['pause jobs.a', 'pause jobs.b', 'resume jobs.b']);
  });
});

@ErrorDef({ fqn: 'com.acme.invoice.InvoiceLockedError' })
class InvoiceLockedError extends BaseError {}

@ErrorDef({ fqn: 'com.acme.product.ProductMissingError' })
class ProductMissingError extends BaseError {}

describe('[42.6] watched errors', () => {
  it('[42.6.1] the errors named on go up when they are created, off stops them, the start takes the whole list', async () => {
    config.load({ sources: [source({ LOG_SHOULD_FETCH_ON_START: 'false' })] });
    const central = new FakeTransport();
    central.answer = { on: ['com.acme.invoice.*'], off: [] };
    hub.use(central);
    await hub.start();
    expect(central.asked).toContain('errors.watched');
    expect(errorHub.watched).toEqual(['com.acme.invoice.*']);
    const raised = (): string[] =>
      central.sent
        .filter((s) => s.channel === 'errors.raised')
        .map((s) => (s.data as { name: string }).name);
    const _first = new InvoiceLockedError({ invoiceId: 7 });
    const _other = new ProductMissingError();
    expect(raised()).toEqual(['com.acme.invoice.InvoiceLockedError']);
    expect(central.sent.find((s) => s.channel === 'errors.raised')?.data).toMatchObject({
      message: '',
      params: { invoiceId: 7 },
    });
    const change = central.handlers.get('errors.watch-changed');
    await change?.({
      on: ['com.acme.product.ProductMissingError', 'not valid!'],
      off: ['com.acme.invoice.*'],
    });
    expect(errorHub.watched).toEqual(['com.acme.product.ProductMissingError']);
    const _again = new InvoiceLockedError();
    const _wrapped = ProductMissingError.from(new Error('gone'));
    expect(raised()).toEqual([
      'com.acme.invoice.InvoiceLockedError',
      'com.acme.product.ProductMissingError',
    ]);
    await change?.({ service: 'another-service', on: ['*'] });
    await change?.({ off: ['com.acme.product.ProductMissingError'] });
    expect(errorHub.watched).toEqual([]);
    expect([_first, _other, _again, _wrapped].length).toBe(4);
  });

  it('[42.6.2] an error made from one told of already is not told again, however deep', async () => {
    config.load({ sources: [source({ LOG_SHOULD_FETCH_ON_START: 'false' })] });
    const central = new FakeTransport();
    central.answer = { on: ['com.acme.*'], off: [] };
    hub.use(central);
    await hub.start();
    const first = new InvoiceLockedError({ invoiceId: 7 });
    const again = ProductMissingError.from(first);
    const deeper = InvoiceLockedError.from(BaseError.from(again));
    const cast = ProductMissingError.cast(first);
    const fresh = ProductMissingError.from(new Error('gone'));
    const raised = central.sent
      .filter((s) => s.channel === 'errors.raised')
      .map((s) => (s.data as { name: string }).name);
    expect(raised).toEqual([
      'com.acme.invoice.InvoiceLockedError',
      'com.acme.product.ProductMissingError',
    ]);
    expect([again, deeper, cast, fresh].length).toBe(4);
  });
});

describe('[42.7] call endpoints', () => {
  it('[42.7.1] a declared endpoint goes up once, or at the start when the hub had no transport', async () => {
    config.load({ sources: [source({ LOG_SHOULD_FETCH_ON_START: 'false' })] });
    const route = { area: 'http', tech: 'memory', role: 'server', method: 'GET' } as const;
    callEndpointTool.declare({ ...route, target: '/orders-api/orders/:orderId' });
    const central = new FakeTransport();
    hub.use(central);
    callEndpointTool.declare({ ...route, target: '/orders-api/orders' });
    callEndpointTool.declare({ ...route, target: '/orders-api/orders' });
    const declared = (): string[] =>
      central.sent
        .filter((s) => s.channel === 'http.endpoint-declared')
        .map((s) => (s.data as { target: string }).target);
    expect(declared()).toEqual(['/orders-api/orders']);
    await hub.start();
    expect(declared()).toEqual(['/orders-api/orders', '/orders-api/orders/:orderId']);
    expect(
      central.sent.findLast((s) => s.channel === 'http.endpoint-declared')?.data,
    ).toMatchObject({
      service: systemInfo.serviceName ?? 'unknown',
      pod: systemInfo.hostname,
      area: 'http',
      role: 'server',
      method: 'GET',
      kind: 'declared',
    });
    expect(
      (
        central.sent.find((s) => s.channel === 'http.endpoint-declared')?.data as {
          serviceVersion?: string;
        }
      ).serviceVersion,
    ).toBe(systemInfo.version);
    expect(callEndpointTool.declared).toHaveLength(2);
  });

  it('[42.7.2] the first call is observed; the refresh sends the declared and the used ones again', () => {
    const central = new FakeTransport();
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
    expect(channels()).toEqual(['grpc.endpoint-observed']);
    callEndpointTool.$testRefresh();
    expect(channels()).toEqual(['grpc.endpoint-observed', 'grpc.endpoint-observed']);
    callEndpointTool.$testRefresh();
    expect(channels()).toHaveLength(2);
    expect(Object.keys(central.sent[0]?.data ?? {})).not.toContain('count');
  });
});
