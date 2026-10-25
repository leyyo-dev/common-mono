import { afterEach, describe, expect, it } from 'vitest';
import {
  BaseError,
  compileHandler,
  config,
  Container,
  defineEndpoint,
  defineHost,
  DeveloperError,
  Field,
  Injectable,
  Lifecycle,
  LogConfig,
  logger,
  OnShutdown,
  Pii,
  Registry,
  Secret,
  setCallScope,
  token,
  consoleSink,
  type CallScope,
  type ConfigSource,
  type Token,
} from '@leyyo/core';

function source(values: Record<string, unknown>): ConfigSource {
  return { name: 'env', keys: () => Object.keys(values), get: (key) => values[key] };
}

afterEach(() => {
  logger.$testReset();
  config.$testReset();
  setCallScope(undefined);
});

class Customer {
  @Field('text') name!: string;
  @Field('text') @Pii({ mask: 'full' }) email!: string;
  @Field('text') @Secret() pin!: string;
}

describe('[14.1] logger', () => {
  it('[14.1.1] writes lines at or above the level, with the logger name and fields', () => {
    const lines = logger.$testCapture();
    const log = logger.named('test.log.Orders').child({ module: 'orders' });
    log.debug('not written');
    log.info('order created', { orderId: 7 });
    expect(log.isEnabled('debug')).toBe(false);
    expect(log.isEnabled('warn')).toBe(true);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      level: 'info',
      logger: 'test.log.Orders',
      message: 'order created',
      fields: { module: 'orders', orderId: 7 },
    });
    expect(lines[0]?.time).toBeInstanceOf(Date);
    expect(lines[0]?.context).toBeUndefined();
  });

  it('[14.1.2] takes the error second and the fields third; a thrown value of any kind is the error', () => {
    const lines = logger.$testCapture();
    logger.error('failed', new BaseError('Boom', { orderId: 1, $code: 'test.boom' }), { step: 2 });
    logger.warn('odd', 'just a string');
    logger.error('plain', new TypeError('bad input'));
    expect(lines[0]).toMatchObject({
      fields: { step: 2 },
      error: { name: 'BaseError', code: 'test.boom', message: 'Boom', params: { orderId: 1 } },
    });
    expect(lines[0]?.error?.stack).toContain('Boom');
    expect(lines[1]?.error).toEqual({ name: 'unknown', message: 'just a string' });
    expect(lines[2]?.error).toMatchObject({ name: 'TypeError', message: 'bad input' });
  });

  it('[14.1.3] masks DTO rules, sensitive keys, credentials and sensitive error values', () => {
    const lines = logger.$testCapture();
    const customer = Object.assign(new Customer(), { name: 'Ada', email: 'a@b.c', pin: '1234' });
    const cyclic: Record<string, unknown> = { id: 1 };
    cyclic['self'] = cyclic;
    logger.info('saved', {
      customer,
      headers: { Authorization: 'Bearer abc', accept: 'json' },
      note: 'Bearer abc.def',
      cyclic,
    });
    logger.error('denied', new BaseError('Denied', { userId: 3, $sensitive: { token: 'x' } }));
    expect(lines[0]?.fields).toEqual({
      customer: { name: 'Ada', email: '***', pin: '***' },
      headers: { Authorization: '[Redacted]', accept: 'json' },
      note: '[Redacted]',
      cyclic: { id: 1, self: '[Circular]' },
    });
    expect(JSON.stringify(lines[1])).not.toContain('"x"');
    expect(lines[1]?.error?.params).toEqual({ userId: 3 });
  });

  it('[14.1.4] carries the group of the error', () => {
    const lines = logger.$testCapture();
    logger.error('mistake', new DeveloperError('test.dev', 'wrong setup'));
    logger.warn('denied', new BaseError('Forbidden', { $group: 'security' }));
    expect(lines.map((l) => l.error?.group)).toEqual(['developer', 'security']);
  });

  it('[14.1.5] takes levels from LogConfig: per name, longest match first, changed by OTA', async () => {
    const lines = logger.$testCapture();
    config.load({
      sources: [source({ LOG_LEVEL: 'warn', LOG_LEVELS: 'test.log.*=debug;test.log.Quiet=error' })],
    });
    logger.info('root info');
    logger.named('test.log.Loud').debug('loud debug');
    logger.named('test.log.Quiet').warn('quiet warn');
    expect(lines.map((l) => l.message)).toEqual(['loud debug']);
    await config.ota.apply({ 'leyyo.core.LogConfig': { level: 'info' } }, { actor: 'ops' });
    logger.info('root info again');
    expect(lines.map((l) => l.message)).toContain('root info again');
    expect(config.get(LogConfig).level).toBe('info');
  });

  it('[14.1.6] adds the context and the values of setFromContext, personal data masked', () => {
    const lines = logger.$testCapture();
    const tenant = token<string>('test.log.tenant');
    const email = token<string>('test.log.email');
    const values = new Map<Token<unknown>, unknown>([
      [tenant, 't1'],
      [email, 'a@b.c'],
    ]);
    const scope: CallScope = {
      isActive: true,
      correlationId: 'corr-1',
      kind: 'http',
      contextId: 4,
      contextPath: [1, 4],
      run: (_kind, fn) => fn(),
      set: () => undefined,
      find: <T>(key: Token<T>) => values.get(key) as T | undefined,
      has: (key) => values.has(key),
      isPii: (key) => key === email,
    };
    setCallScope(scope);
    logger.setFromContext((read) => ({ tenant: read(tenant), email: read(email) }));
    logger.info('in context');
    logger.setFromContext(() => {
      throw new BaseError('no tenant');
    });
    logger.info('broken callback');
    expect(lines[0]?.context).toEqual({
      kind: 'http',
      contextId: 4,
      contextPath: [1, 4],
      correlationId: 'corr-1',
      values: { tenant: 't1', email: '[Redacted]' },
    });
    expect(lines[1]?.context?.fromContextError).toBe('no tenant');
    expect(lines[1]?.message).toBe('broken callback');
  });

  it('[14.1.7] a failing sink does not stop the others; the console sink writes by level', () => {
    const written: string[] = [];
    const out = {
      debug: (text: string) => written.push(`debug ${text}`),
      info: (text: string) => written.push(`info ${text}`),
      warn: (text: string) => written.push(`warn ${text}`),
      error: (text: string) => written.push(`error ${text}`),
    };
    logger.useSinks(
      {
        write: () => {
          throw new BaseError('sink down');
        },
      },
      consoleSink({ console: out }),
    );
    logger.named('test.log.Sink').warn('careful');
    logger.error('broken');
    expect(written).toEqual(['warn WARN [test.log.Sink] careful', 'error ERROR broken']);
  });
});

const hostDef = defineHost({ fqn: 'test.log.Controller', context: 'http' });
const Host = hostDef.factory(() => hostDef.decorate());
const getDef = defineEndpoint<string>({ fqn: 'test.log.Get', context: 'http' });
const Get = getDef.factory((path: string) => getDef.decorate(path));

@Host()
class LogController {
  @Get('/crash') crash(): never {
    throw new DeveloperError('test.log.crash', 'crashed');
  }

  @Get('/refuse') refuse(): never {
    throw new BaseError('Not here', { $status: 404 });
  }

  @Get('/ok') ok(): string {
    return 'fine';
  }
}

describe('[14.2] what the core logs', () => {
  const plan = (member: string) =>
    compileHandler(LogController, member, {
      container: new Container({ classes: [LogController] }),
    });

  it('[14.2.1] a 5xx call at error, a 4xx call at debug, every call with its duration', async () => {
    const lines = logger.$testCapture();
    config.load({ sources: [source({ LOG_LEVEL: 'debug' })] });
    await plan('crash').invoke(undefined);
    await plan('refuse').invoke(undefined);
    await plan('ok').invoke(undefined);
    const failed = lines.find((l) => l.message === 'handler failed');
    expect(failed).toMatchObject({
      level: 'error',
      logger: 'LogController',
      error: { code: 'test.log.crash', group: 'developer' },
      fields: { context: 'http', status: 500 },
    });
    expect(lines.find((l) => l.message === 'handler refused the call')?.level).toBe('debug');
    const durations = lines.filter((l) => l.message === 'handler finished');
    expect(durations).toHaveLength(3);
    expect(durations[0]?.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('[14.2.2] the lifecycle logs its start, its stop and a failing stop hook', async () => {
    const lines = logger.$testCapture();
    @Injectable()
    class Closer {
      @OnShutdown() close(): void {
        throw new BaseError('close failed');
      }
    }
    const container = new Container({ classes: [Closer] });
    const lifecycle = new Lifecycle({ container, registry: new Registry() });
    await lifecycle.start();
    await lifecycle.stop();
    expect(lines.map((l) => l.message)).toEqual([
      'config loaded',
      'application started',
      'lifecycle hook failed',
      'application stopped',
    ]);
    expect(lines[2]).toMatchObject({
      level: 'error',
      logger: 'leyyo.core.Lifecycle',
      fields: { stage: 'shutdown', member: 'close' },
    });
  });
});
