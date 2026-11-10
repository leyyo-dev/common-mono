import { afterEach, describe, expect, it } from 'vitest';
import {
  BaseError,
  ConflictError,
  DeveloperError,
  hookReplyTool,
  InternalServerError,
  ServiceUnavailableError,
  sourceHooks,
  systemInfo,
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
  messagingHookTool,
  messagingPolicyTool,
  type MessagingHook,
  type MessagingPolicy,
  type ConfigSource,
  type HookTransport,
  type SourceClosed,
  type SourceHook,
  type SourceOpened,
} from '@leyyo/core';

@Config('hook.test.PoolConfig', { prefix: 'HT_POOL' })
class PoolConfig {
  @Field('integer | undefined') max: number | undefined;
  @Field('text | undefined') @Secret() token: string | undefined;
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
  @Field('text') host!: string;
  @Field('text | undefined') @Secret() password: string | undefined;
  @Field(PoolConfig) pool!: PoolConfig;
}

/** A driver connection, for its class name. */
class FakeDriver {
  readonly tech = 'fake';
}

const KEY = { id: 'k1', secret: 'hook-test-key' };

/** A config source of fixed values. */
const env = (values: Record<string, string>): ConfigSource => ({
  name: 'env',
  keys: () => Object.keys(values),
  get: (key) => values[key],
});

/** Waits until the hooks' calls, which are not awaited, ran. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** A transport that keeps what it is sent. */
function fakeTransport(sent: { channel: string; data: object }[]): HookTransport {
  return {
    send: (channel, data) => {
      sent.push({ channel, data });
      return Promise.resolve();
    },
    request: () => Promise.reject(new Error('no request')),
    consume: () => Promise.resolve(() => Promise.resolve()),
  };
}

afterEach(() => {
  config.$testReset();
  sourceHooks.$testReset();
});

describe('[36.1] digests', () => {
  it('[36.1.1] the same secret and key give the same digest, another key another one', () => {
    const one = sourceHookTool.digest('Fener77!!', KEY);
    expect(one).toEqual(sourceHookTool.digest('Fener77!!', KEY));
    expect(one.algorithm).toBe('hmac-sha256');
    expect(one.keyId).toBe('k1');
    expect(one.value).toMatch(/^[0-9a-f]{64}$/);
    expect(one.value).not.toContain('Fener');
    expect(sourceHookTool.digest('Fener77!!', { id: 'k2', secret: 'other' }).value).not.toBe(
      one.value,
    );
    expect(sourceHookTool.digest('other', KEY).value).not.toBe(one.value);
  });
});

describe('[36.2] hook sets', () => {
  it('[36.2.1] an empty set builds nothing', async () => {
    const hooks = new HookSet<SourceHook>('test', '@leyyo/core');
    let built = 0;
    hooks.$leyyo.emit('opened', () => {
      built += 1;
      return {};
    });
    await settle();
    expect(hooks.isEmpty).toBe(true);
    expect(built).toBe(0);
  });

  it('[36.2.2] a hook object gets its event, a transport the channel {area}.{event}', async () => {
    const hooks = new HookSet<SourceHook & { runStarted?(e: object): void }>('test', '@leyyo/core');
    const got: object[] = [];
    const sent: { channel: string; data: object }[] = [];
    hooks.add({ opened: (e) => void got.push(e) });
    hooks.add(fakeTransport(sent));
    hooks.$leyyo.emit('opened', () => ({ a: 1 }));
    hooks.$leyyo.emit('runStarted', () => ({ b: 2 }));
    await settle();
    expect(got).toEqual([{ a: 1 }]);
    expect(sent).toEqual([
      { channel: 'test.opened', data: { a: 1 } },
      { channel: 'test.run-started', data: { b: 2 } },
    ]);
    expect(hooks.$leyyo.transports).toHaveLength(1);
  });

  it('[36.2.3] a failing hook is dropped and never reaches the caller', async () => {
    const hooks = new HookSet<SourceHook>('test', '@leyyo/core');
    const got: object[] = [];
    hooks.add({ opened: () => Promise.reject(new Error('down')) });
    hooks.add({
      opened: () => {
        throw new Error('sync');
      },
    });
    hooks.add({ opened: (e) => void got.push(e) });
    expect(() => {
      hooks.$leyyo.emit('opened', () => ({ a: 1 }));
    }).not.toThrow();
    await settle();
    expect(got).toEqual([{ a: 1 }]);
  });

  it('[36.2.4] deliver waits for every hook and resolves when all took the event', async () => {
    const hooks = new HookSet<SourceHook>('test', '@leyyo/core');
    const got: object[] = [];
    const sent: { channel: string; data: object }[] = [];
    hooks.add({
      opened: async (e) => {
        await settle();
        got.push(e);
      },
    });
    hooks.add({ closed: () => undefined });
    hooks.add(fakeTransport(sent));
    await hooks.$leyyo.deliver('opened', () => ({ a: 1 }));
    expect(got).toEqual([{ a: 1 }]);
    expect(sent).toEqual([{ channel: 'test.opened', data: { a: 1 } }]);
  });

  it('[36.2.5] deliver rejects with the failure of a hook, or all of them', async () => {
    const hooks = new HookSet<SourceHook>('test', '@leyyo/core');
    const down = new Error('down');
    hooks.add({ opened: () => Promise.reject(down) });
    hooks.add({ opened: () => undefined });
    await expect(hooks.$leyyo.deliver('opened', () => ({}))).rejects.toBe(down);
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
    expect(error).toBeInstanceOf(MultipleError);
    expect((error as MultipleError).items).toHaveLength(2);
  });
});

describe('[36.3] data-source events', () => {
  it('[36.3.1] options: plain fields as they are, secrets digested, objects left out', async () => {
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
    await settle();
    const [event] = got;
    expect(event).toMatchObject({
      area: 'test',
      tech: 'fake',
      name: 'main',
      driver: 'FakeDriver',
      given: 'options',
      hasNative: true,
      omitted: ['credential'],
    });
    expect(event?.config).toBeUndefined();
    expect(event?.fields['host']).toBe('db');
    expect(event?.fields['tags']).toEqual(['a', 'b']);
    expect(event?.fields['password']).toEqual(sourceHookTool.digest('Fener77!!', KEY));
    expect(event?.fields['pool']).toEqual({ max: 5, token: sourceHookTool.digest('t0k', KEY) });
    expect(JSON.stringify(event)).not.toContain('Fener77');
  });

  it('[36.3.2] without a key secrets are left out; a config names its section and keys', async () => {
    config.load({ sources: [env({ HT_DRIVER_HOST: 'db', HT_DRIVER_PASSWORD: 'p' })] });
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
    await settle();
    const [event] = got;
    expect(event?.given).toBe('config');
    expect(event?.hasNative).toBe(false);
    expect(event?.fields['host']).toBe('db');
    expect(event?.fields['password']).toBeUndefined();
    expect(event?.omitted).toContain('password');
    expect(event?.config?.fqn).toBe('hook.test.DriverConfig');
    expect(event?.config?.prefix).toBe('HT_DRIVER');
    expect(event?.config?.keys.map((k) => k.key)).toContain('HT_DRIVER_HOST');
  });

  it('[36.3.3] closed tells how long the connection was open', async () => {
    const hooks = new HookSet<SourceHook>('test', '@leyyo/core');
    const got: SourceClosed[] = [];
    hooks.add({ closed: (e) => void got.push(e) });
    sourceHookTool.closed(hooks, {
      area: 'test',
      tech: 'fake',
      name: 'main',
      openedAt: Date.now() - 50,
    });
    await settle();
    expect(got[0]?.openMs).toBeGreaterThanOrEqual(50);
    expect(got[0]?.name).toBe('main');
  });
});

describe('[36.4] hook replies', () => {
  it('[36.4.1] an answer is unwrapped as its data', () => {
    const reply = hookReplyTool.ok({ ids: ['a'] });
    expect(hookReplyTool.isReply(reply)).toBe(true);
    expect(hookReplyTool.unwrap(reply)).toEqual({ ids: ['a'] });
  });

  it('[36.4.2] a registered error comes back as its class with its params', () => {
    const reply = hookReplyTool.fail(new ConflictError({ job: 'x' }));
    expect(hookReplyTool.isReply(JSON.parse(JSON.stringify(reply)))).toBe(true);
    let thrown: unknown;
    try {
      hookReplyTool.unwrap(JSON.parse(JSON.stringify(reply)) as typeof reply);
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(ConflictError);
    expect((thrown as ConflictError).params['job']).toBe('x');
  });

  it('[36.4.3] an unknown name keeps its name; a foreign error leaves as InternalServerError', () => {
    let thrown: unknown;
    try {
      hookReplyTool.unwrap({
        isOk: false,
        error: { name: 'JobLockedError', message: 'm', params: {} },
      });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(BaseError);
    expect((thrown as BaseError).name).toBe('JobLockedError');
    const foreign = hookReplyTool.fail(new Error('secret detail'));
    expect(foreign.isOk).toBe(false);
    expect(!foreign.isOk && foreign.error.name).toBe(InternalServerError.name);
    expect(JSON.stringify(foreign)).not.toContain('secret detail');
    expect(hookReplyTool.isReply({ isOk: false })).toBe(false);
    expect(hookReplyTool.isReply('x')).toBe(false);
  });

  it('[36.4.4] a developer error and a 5xx leave as a bare InternalServerError', () => {
    for (const error of [
      new DeveloperError('leyyo.test.wrong-setup', 'secret setup detail', { key: 'k' }),
      new ServiceUnavailableError({ host: 'db-internal' }),
    ]) {
      const reply = hookReplyTool.fail(error);
      expect(!reply.isOk && reply.error.name).toBe(InternalServerError.name);
      expect(JSON.stringify(reply)).not.toContain('secret setup detail');
      expect(JSON.stringify(reply)).not.toContain('db-internal');
    }
  });
});

describe('[36.5] the origin of source events', () => {
  it('[36.5.1] opened and closed name the service and the pod', async () => {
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
    await settle();
    expect(got).toHaveLength(2);
    for (const event of got) {
      expect(event.service).toBe(systemInfo.serviceName ?? 'unknown');
      expect(event.pod).toBe(systemInfo.hostname);
    }
  });
});

describe('[36.6] hooks of every source and of one connection', () => {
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

  it('[36.6.1] a hook of every source takes the events of an area with no hooks of its own', async () => {
    const got: string[] = [];
    const sent: { channel: string; data: object }[] = [];
    sourceHooks.hook(recorder(got, 'every'));
    sourceHooks.hook(fakeTransport(sent));
    open(new HookSet<SourceHook>('test', '@leyyo/core'));
    await settle();
    expect(got).toEqual(['every']);
    expect(sent.map((s) => s.channel)).toEqual(['test.opened']);
  });

  it('[36.6.2] a connection with hooks of its own skips the defaults', async () => {
    const got: string[] = [];
    const area = new HookSet<SourceHook>('test', '@leyyo/core');
    area.add(recorder(got, 'area'));
    sourceHooks.hook(recorder(got, 'every'));
    const own = new HookSet<SourceHook>('test', '@leyyo/core');
    own.add(recorder(got, 'own'));
    open(area, own);
    open(area);
    await settle();
    expect(got).toEqual(['own', 'every', 'area']);
  });

  it('[36.6.3] a default with override replaces the hooks of the connection', async () => {
    const got: string[] = [];
    const area = new HookSet<SourceHook>('test', '@leyyo/core');
    area.add(recorder(got, 'area'));
    sourceHooks.hook(recorder(got, 'every'), { override: true });
    const own = new HookSet<SourceHook>('test', '@leyyo/core');
    own.add(recorder(got, 'own'));
    open(area, own);
    await settle();
    expect(got).toEqual(['every']);
  });

  it('[36.6.4] with no hook anywhere nothing is built', async () => {
    let built = 0;
    const area = new HookSet<SourceHook>('test', '@leyyo/core');
    expect(area.$leyyo.isIdle({ defaults: [] })).toBe(true);
    area.$leyyo.emit('opened', () => {
      built += 1;
      return {};
    });
    await settle();
    expect(built).toBe(0);
  });

  it('[36.6.5] the hub sends the events of every source through the transport of the area sources', async () => {
    const central: { channel: string; data: object }[] = [];
    const registry: { channel: string; data: object }[] = [];
    hub.use(fakeTransport(central));
    open(new HookSet<SourceHook>('test', '@leyyo/core'));
    await settle();
    expect(central.map((s) => s.channel)).toEqual(['test.opened']);
    hub.$testReset();
    sourceHooks.$testReset();
    hub.use(fakeTransport(central));
    hub.use(fakeTransport(registry), { areas: ['sources'] });
    open(new HookSet<SourceHook>('test', '@leyyo/core'));
    await settle();
    expect(central).toHaveLength(1);
    expect(registry.map((s) => s.channel)).toEqual(['test.opened']);
    hub.$testReset();
  });
});

describe('[36.7] messaging endpoints', () => {
  it('[36.7.1] endpoints go up once, the refresh sends the declared and the used ones again', async () => {
    const sent: { channel: string; data: object }[] = [];
    sourceHooks.hook(fakeTransport(sent));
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
    await settle();
    expect(sent.map((s) => s.channel)).toEqual([
      'broker.endpoint-declared',
      'broker.endpoint-observed',
      'broker.endpoint-assigned',
      'broker.endpoint-assigned',
    ]);
    expect(sent[0]?.data).toMatchObject({
      role: 'reader',
      target: 'orders.order-created',
      group: 'billing.invoice-generator',
      kind: 'declared',
    });
    expect(sent[3]?.data).toMatchObject({ kind: 'assigned', details: { partitions: [1] } });
    sent.length = 0;
    messagingHookTool.$testRefresh();
    await settle();
    expect(sent.map((s) => s.channel)).toEqual([
      'broker.endpoint-declared',
      'broker.endpoint-observed',
    ]);
    sent.length = 0;
    messagingHookTool.$testRefresh();
    idle();
    await settle();
    expect(sent.map((s) => `${s.channel} ${(s.data as { target: string }).target}`)).toEqual([
      'broker.endpoint-declared orders.order-created',
      'broker.endpoint-observed orders.order-paid',
    ]);
    messagingHookTool.$testReset();
  });
});

describe('[36.8] messaging policies', () => {
  const self = systemInfo.serviceName ?? 'unknown';
  const policy: MessagingPolicy = {
    target: 'orders.order-created',
    owner: 'order-service',
    access: { writers: ['import-service'], readers: ['billing-service'] },
    isSensitive: true,
    category: 'order',
  };

  it('[36.8.1] the owner always writes, a list limits its role, no list allows every service', () => {
    expect(messagingPolicyTool.isAllowed(policy, 'writer', 'order-service')).toBe(true);
    expect(messagingPolicyTool.isAllowed(policy, 'writer', 'import-service')).toBe(true);
    expect(messagingPolicyTool.isAllowed(policy, 'writer', 'billing-service')).toBe(false);
    expect(messagingPolicyTool.isAllowed(policy, 'reader', 'billing-service')).toBe(true);
    expect(messagingPolicyTool.isAllowed(policy, 'reader', 'order-service')).toBe(false);
    const open: MessagingPolicy = { target: 'x', owner: 'order-service' };
    expect(messagingPolicyTool.isAllowed(open, 'reader', 'any-service')).toBe(true);
    expect(messagingPolicyTool.isAllowed(undefined, 'writer', 'any-service')).toBe(true);
    expect(messagingPolicyTool.nameOf(policy)).toBe('orders.order-created');
    expect(messagingPolicyTool.nameOf('orders.order-paid')).toBe('orders.order-paid');
    expect(messagingPolicyTool.policyOf('orders.order-paid')).toBeUndefined();
  });

  it('[36.8.2] a declared reader or writer outside the policy is a developer error', () => {
    expect(() => {
      messagingPolicyTool.checkDeclared('broker', policy, 'reader');
    }).toThrow(DeveloperError);
    let caught: unknown;
    try {
      messagingPolicyTool.checkDeclared('broker', policy, 'writer');
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(DeveloperError);
    expect((caught as DeveloperError).params).toMatchObject({
      $code: 'leyyo.core.messaging.not-allowed',
      target: 'orders.order-created',
      role: 'writer',
      owner: 'order-service',
    });
    const mine: MessagingPolicy = { ...policy, owner: self };
    expect(() => {
      messagingPolicyTool.checkDeclared('broker', mine, 'writer');
    }).not.toThrow();
    expect(() => {
      messagingPolicyTool.checkDeclared('broker', 'orders.x', 'reader');
    }).not.toThrow();
  });

  it('[36.8.3] endpoint reports carry the policy and say when the service is outside it', async () => {
    const sent: { channel: string; data: object }[] = [];
    sourceHooks.hook(fakeTransport(sent));
    const area = new HookSet<MessagingHook>('broker', '@leyyo/core');
    messagingHookTool.declared(area, {
      area: 'broker',
      tech: 'kafka',
      source: 'main',
      role: 'reader',
      target: policy.target,
      policy,
    });
    await settle();
    expect(sent[0]?.data).toMatchObject({
      target: 'orders.order-created',
      policy: { owner: 'order-service', isSensitive: true, category: 'order' },
      isOutsidePolicy: true,
    });
    messagingHookTool.$testReset();
  });
});

describe('[36.9] endpoint stats', () => {
  const input = {
    area: 'broker',
    tech: 'kafka',
    source: 'main',
    role: 'reader',
    target: 'orders.order-created',
    group: 'billing.invoice-generator',
  } as const;

  it('[36.9.1] counts go up with the stats and start again; an idle endpoint sends none', async () => {
    const sent: { channel: string; data: object }[] = [];
    sourceHooks.hook(fakeTransport(sent));
    const area = new HookSet<MessagingHook>('broker', '@leyyo/core');
    const counter = messagingHookTool.counter(area, input);
    expect(messagingHookTool.counter(area, input)).toBe(counter);
    counter.done();
    counter.done();
    counter.failed();
    counter.deadLettered();
    await messagingHookTool.$testStats();
    await settle();
    expect(sent.map((s) => s.channel)).toEqual(['broker.endpoint-stats']);
    expect(sent[0]?.data).toMatchObject({
      target: 'orders.order-created',
      kind: 'stats',
      stats: { done: 2, failed: 1, deadLettered: 1 },
    });
    expect((sent[0]?.data as { stats: { lastAt?: string } }).stats.lastAt).toBeTypeOf('string');
    sent.length = 0;
    await messagingHookTool.$testStats();
    await settle();
    expect(sent).toEqual([]);
    messagingHookTool.$testReset();
  });

  it('[36.9.2] a lag goes up also without messages; a failing lag is left out', async () => {
    const sent: { channel: string; data: object }[] = [];
    sourceHooks.hook(fakeTransport(sent));
    const area = new HookSet<MessagingHook>('broker', '@leyyo/core');
    messagingHookTool.counter(area, input, () => Promise.resolve(42));
    const failing = messagingHookTool.counter(area, { ...input, target: 'orders.order-paid' }, () =>
      Promise.reject(new ConflictError()),
    );
    failing.done();
    await messagingHookTool.$testStats();
    await settle();
    expect(sent.map((s) => (s.data as { stats: object }).stats)).toEqual([
      expect.objectContaining({ done: 0, lag: 42 }),
      expect.not.objectContaining({ lag: expect.anything() as unknown }),
    ]);
    messagingHookTool.$testReset();
  });
});
