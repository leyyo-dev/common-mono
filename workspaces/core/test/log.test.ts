import { afterEach, describe, expect, it, vi } from 'vitest';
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
  logger,
  OnShutdown,
  Pii,
  Registry,
  Secret,
  setCallScope,
  token,
  Fqn,
  InjectLogger,
  LogSchemaProvider,
  LogWriterProvider,
  LogWriterSetup,
  LogSchemaSetup,
  OnBootstrap,
  parseInput,
  knownPii,
  ERROR_LOGGED,
  renderText,
  type LogFormat,
  type LogLine,
  type LogRecord,
  type LogSchemaOptions,
  type LogWriterOptions,
  type Logger,
  type CallScope,
  type Token,
  type LogLevel,
} from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

/** A writer of these tests: keeps every line, as `level text` when `withLevel` is set. */
class ArrayWriterProvider extends LogWriterProvider<string[]> {
  readonly formats: readonly LogFormat[] = ['json', 'text'];
  readonly native: string[];
  readonly #withLevel: boolean;

  static create(
    out: string[],
    withLevel = false,
    name?: string,
  ): LogWriterSetup<ArrayWriterProvider> {
    return new LogWriterSetup(name, (o, n) => new ArrayWriterProvider(n, out, withLevel, o.writer));
  }

  protected constructor(
    name: string | undefined,
    out: string[],
    withLevel: boolean,
    options: LogWriterOptions | undefined,
  ) {
    super('array', name, options);
    this.native = out;
    this.#withLevel = withLevel;
  }

  protected write(line: LogLine, format: LogFormat): void {
    const text = format === 'json' ? this.json(line) : this.text(line);
    this.native.push(this.#withLevel ? `${line.record.level} ${text}` : text);
  }
}

/** Targets of the context mapping of `MapSchemaProvider`. */
interface MapTarget {
  value(name: string, value: unknown): void;
}

/** A schema of these tests: a few names of the record and the mapped context values. */
class MapSchemaProvider extends LogSchemaProvider<MapTarget> {
  static create(): LogSchemaSetup<MapSchemaProvider, MapTarget> {
    return new LogSchemaSetup(undefined, (o, n) => new MapSchemaProvider(n, o.schema));
  }

  protected constructor(name: string | undefined, options?: LogSchemaOptions<MapTarget>) {
    super('map', name, options);
  }

  toObject(record: LogRecord): Record<string, unknown> {
    return { level: record.level, message: record.message, values: record.mapped };
  }

  protected createTarget(out: Record<string, unknown>): MapTarget {
    return {
      value: (name, value) => {
        if (value !== undefined) {
          out[name] = value;
        }
      },
    };
  }
}

afterEach(() => {
  logger.$testReset();
  config.$testReset();
  setCallScope(undefined);
  knownPii.$testReset();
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
      error: { name: 'BaseError', message: 'Boom', params: { orderId: 1 } },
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

  it('[14.1.5] levels: the general level, the rules of a log package by name, rebuilt on change', () => {
    const lines = logger.$testCapture();
    config.load({ sources: [testTool.source({ LOG_LEVEL: 'warn' }, 'env')] });
    const levels = new Map<string, LogLevel>([['test.log.Loud', 'debug']]);
    logger.useRules({ levelOf: (name) => levels.get(name), piiKeys: () => [] });
    logger.info('root info');
    logger.named('test.log.Loud').debug('loud debug');
    logger.named('test.log.Quiet').warn('quiet warn');
    expect(logger.levelOf('test.log.Loud')).toBe('debug');
    expect(logger.levelOf('test.log.Quiet')).toBe('warn');
    levels.set('test.log.Quiet', 'error');
    logger.rulesChanged();
    logger.named('test.log.Quiet').warn('quiet warn again');
    expect(lines.map((l) => l.message)).toEqual(['loud debug', 'quiet warn']);
    expect(() => logger.useRules({ levelOf: () => undefined, piiKeys: () => [] })).toThrow(
      expect.objectContaining({ code: 'leyyo.core.log.already-set' }) as Error,
    );
  });

  it('[14.1.6] the schema maps context values; personal data masked, a throwing mapping noted', () => {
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
    let isBroken = false;
    MapSchemaProvider.create()
      .schema({
        context: (read, to) => {
          if (isBroken) {
            throw new BaseError('no tenant');
          }
          to.value('tenant', read(tenant));
          to.value('email', read(email));
        },
      })
      .attach();
    logger.info('in context');
    isBroken = true;
    logger.info('broken mapping');
    expect(lines[0]?.context).toEqual({
      kind: 'http',
      contextId: 4,
      contextPath: [1, 4],
      correlationId: 'corr-1',
    });
    expect(lines[0]?.mapped).toEqual({ tenant: 't1', email: '[Redacted]' });
    expect(lines[1]?.problems).toEqual(['mapContext: no tenant']);
    expect(lines[1]?.message).toBe('broken mapping');
  });

  it('[14.1.7] one writer per process, with its own text line; a failing writer never throws', () => {
    const written: string[] = [];
    logger.setFormat('text');
    ArrayWriterProvider.create(written, true)
      .writer({
        textFormatter: (line) =>
          `${line.record.level}|${line.record.message}|${(line.record.tags ?? []).join(',')}`,
      })
      .attach();
    logger.named('test.log.Sink').debug('quiet');
    logger.warn('careful');
    logger.tagged('audit').info('user deleted');
    expect(written).toEqual(['warn warn|careful|', 'info info|user deleted|audit']);
    expect(logger.status().lines).toBe(2);
    expect(() => ArrayWriterProvider.create([], false, 'second').attach()).toThrow(
      'already has a provider (array)',
    );
    class Broken extends LogWriterProvider<undefined> {
      readonly formats: readonly LogFormat[] = ['json', 'text'];
      readonly native = undefined;
      static create(): LogWriterSetup<Broken> {
        return new LogWriterSetup(undefined, () => new Broken());
      }
      protected constructor() {
        super('broken', undefined);
      }
      protected write(): void {
        throw new BaseError('writer down');
      }
    }
    logger.$testReset();
    Broken.create().attach();
    expect(() => {
      logger.error('still fine');
    }).not.toThrow();
  });

  it('[14.1.8] the format from env, then code once; one schema; JSON never lost', () => {
    const written: string[] = [];
    ArrayWriterProvider.create(written).attach();
    config.load({ sources: [testTool.source({ LOG_FORMAT: 'json' }, 'env')] });
    expect(logger.format).toBe('json');
    logger.info('as json', { a: 1 });
    expect(JSON.parse(written[0] ?? '')).toMatchObject({
      level: 'info',
      message: 'as json',
      fields: { a: 1 },
    });
    class Odd extends MapSchemaProvider {
      static createOdd(): LogSchemaSetup<Odd> {
        return new LogSchemaSetup(undefined, () => new Odd(undefined));
      }
      override toObject(): Record<string, unknown> {
        return { big: 1n };
      }
    }
    Odd.createOdd().attach();
    expect(logger.schema).toBeInstanceOf(Odd);
    logger.info('odd line');
    expect(JSON.parse(written[1] ?? '')).toMatchObject({
      message: 'odd line',
      problems: ['[Unserializable log line]'],
    });
    expect(() => MapSchemaProvider.create().attach()).toThrow('already has a provider');
    logger.setFormat('text');
    expect(() => logger.setFormat('json')).toThrow('only once');
    logger.info('as text');
    expect(written[2]).toMatch(/INFO {3}as text$/);
  });

  it('[14.1.9] an unsupported format fails at start on a server; on a developer machine text is written', () => {
    const lines: string[] = [];
    class JsonOnly extends LogWriterProvider<undefined> {
      readonly formats: readonly LogFormat[] = ['json'];
      override readonly schemas = ['ecs'];
      readonly native = undefined;
      static create(): LogWriterSetup<JsonOnly> {
        return new LogWriterSetup(undefined, () => new JsonOnly());
      }
      protected constructor() {
        super('elastic', undefined);
      }
      protected write(line: { text(): string }): void {
        lines.push(line.text());
      }
    }
    JsonOnly.create().attach();
    config.load({ sources: [testTool.source({ LOG_FORMAT: 'json' }, 'env')] });
    expect(() => {
      logger.verify();
    }).toThrow('log writer "elastic" cannot write json in schema "leyyo"');
    config.$testReset();
    config.load({ sources: [testTool.source({ LOG_FORMAT: 'json', IS_LOCAL: 'true' }, 'env')] });
    expect(() => {
      logger.verify();
    }).not.toThrow();
  });

  it('[14.1.10] lazy fields run only when the line is written; a throwing one is noted', () => {
    const lines = logger.$testCapture();
    let calls = 0;
    const fields = () => {
      calls += 1;
      return { heavy: 'x' };
    };
    logger.debug('skipped', fields);
    logger.info('written', fields);
    logger.info('broken', () => {
      throw new BaseError('no dump');
    });
    expect(calls).toBe(1);
    expect(lines[0]?.fields).toEqual({ heavy: 'x' });
    expect(lines[1]?.problems).toEqual(['fields: no dump']);
  });

  it('[14.1.11] the text line: one line per record, line breaks of values escaped', () => {
    const text = renderText({
      level: 'warn',
      time: new Date(2026, 9, 26, 14, 3, 12, 345),
      logger: 'Orders',
      message: 'saved\nFAKE LINE',
      fields: { note: 'a\r\nb', id: 7 },
      durationMs: 3.4,
      context: { kind: 'http', contextId: 4, correlationId: 'ab12cd34ef' },
      mapped: { labels: { tenant: 't1' } },
    });
    expect(text).toBe(
      '14:03:12.345  WARN   Orders  saved\\nFAKE LINE  note="a\\r\\nb" id=7  labels.tenant=t1  3ms  http#4·ab12cd34',
    );
    expect(text.split('\n')).toHaveLength(1);
  });

  it('[14.1.12] @InjectLogger names the logger after the class', () => {
    @Fqn('test.log.Injected')
    class Injected {
      @InjectLogger() accessor log!: Logger;
    }
    expect(new Injected().log.name).toBe('test.log.Injected');
  });

  it('[14.1.13] PII keys: built in, env, code and the rules of a log package', () => {
    const lines = logger.$testCapture();
    config.load({ sources: [testTool.source({ LOG_PII_KEYS: 'iban' }, 'env')] });
    logger.addPiiKeys(['Email']);
    logger.useRules({ levelOf: () => undefined, piiKeys: () => ['phone'] });
    logger.info('keys', { email: 'a@b.c', iban: 'TR00', phone: '555', password: 'x', name: 'Ada' });
    const line = lines.find((l) => l.message === 'keys');
    expect(line?.fields).toEqual({
      email: '[Redacted]',
      iban: '[Redacted]',
      phone: '[Redacted]',
      password: '[Redacted]',
      name: 'Ada',
    });
    const sources = new Map(logger.piiKeys().map((k) => [k.key, k.source]));
    expect([
      sources.get('password'),
      sources.get('iban'),
      sources.get('email'),
      sources.get('phone'),
    ]).toEqual(['builtin', 'env', 'code', 'rules']);
  });

  it('[14.1.14] values once seen as personal data are masked bare too, but not numbers', () => {
    const lines = logger.$testCapture();
    knownPii.$testReset();
    class Signup {
      @Field('text') @Pii() email!: string;
      @Field('text') @Pii() pin!: string;
    }
    parseInput({ email: 'ada@example.com', pin: '48213' }, Signup);
    logger.info('bare', { contact: 'ada@example.com', code: '48213', other: 'ada@example.org' });
    expect(lines[0]?.fields).toEqual({
      contact: '[Redacted]',
      code: '48213',
      other: 'ada@example.org',
    });
  });

  it('[14.1.15] values are cut to the limits and the line is marked truncated', () => {
    const lines = logger.$testCapture();
    logger.setLimits({ maxString: 5, maxItems: 2, maxKeys: 2 });
    expect(() => logger.setLimits({ maxDepth: 3 })).toThrow('only once');
    logger.info('big', { text: 'abcdefgh', list: [1, 2, 3, 4] });
    logger.info('wide', { a: 1, b: 2, c: 3 });
    logger.info('small', { a: 1 });
    expect(lines[0]?.fields).toEqual({ text: 'abcde…[+3 chars]', list: [1, 2, '[+2 more]'] });
    expect(lines[0]?.truncated).toBe(true);
    expect(lines[1]?.fields).toEqual({ a: 1, b: 2, '…': '[+1 keys]' });
    expect(lines[2]?.truncated).toBeUndefined();
  });

  it('[14.1.16] an error logged twice is short the second time; causes and aggregates are written', () => {
    const lines = logger.$testCapture();
    const root = new BaseError('db down', { $code: 'test.db' });
    class SaveError extends BaseError {}
    const wrapped = SaveError.from(root, 'save failed');
    logger.named('test.log.Repo').error('first', root);
    logger.error('second', wrapped);
    logger.error('again', root);
    const native = new Error('outer', { cause: new Error('inner', { cause: 'text cause' }) });
    logger.error('native', native);
    logger.error('many', new AggregateError([new Error('a'), new Error('b')], 'both failed'));
    expect(lines[1]?.error?.causes).toEqual([
      { name: 'BaseError', message: 'db down', alreadyLogged: true },
    ]);
    expect(lines[2]?.error).toEqual({
      name: 'BaseError',
      message: 'db down',
      alreadyLogged: { logger: 'test.log.Repo', count: 2 },
    });
    expect(lines[3]?.error?.causes).toEqual([
      { name: 'Error', message: 'inner' },
      { name: 'unknown', message: 'text cause' },
    ]);
    expect(lines[4]?.error?.items?.map((i) => i.message)).toEqual(['a', 'b']);
    expect(Object.keys(root)).not.toContain(String(ERROR_LOGGED));
  });

  it('[14.1.17] stacks are written as they are, or shaped by a stack package', () => {
    const lines = logger.$testCapture();
    const error = new BaseError('boom');
    error.stack = ['BaseError: boom', '    at /srv/app/src/main.ts:3:1'].join('\n');
    logger.error('failed', error);
    expect(lines[0]?.error?.stack).toBe(error.stack);
    logger.useStackShaper((stack) => stack.replaceAll('/srv/app/src/', '~/'));
    // An error is written with its stack once; a new one shows the shaping.
    const again = new BaseError('boom');
    again.stack = error.stack;
    logger.error('failed again', again);
    expect(lines[1]?.error?.stack).toBe(['BaseError: boom', '    at ~/main.ts:3:1'].join('\n'));
    expect(() => logger.useStackShaper((stack) => stack)).toThrow(
      expect.objectContaining({ code: 'leyyo.core.log.already-set' }) as Error,
    );
  });

  it('[14.1.18] a level that is off is one empty function, switched by OTA and the config', () => {
    const log = logger.named('test.log.Switch');
    // A switch is built on its first use after a change; isEnabled builds it.
    const built = (): typeof log => {
      log.isEnabled('info');
      return log;
    };
    // The default level is info: trace and debug share the empty method, info writes.
    expect(built().debug).toBe(log.trace);
    expect(log.info).not.toBe(log.debug);
    const lines = logger.$testCapture();
    log.debug('hidden');
    let level: LogLevel | undefined = 'debug';
    logger.useRules({
      levelOf: (name) => (name === 'test.log.Switch' ? level : undefined),
      piiKeys: () => [],
    });
    logger.rulesChanged();
    expect(built().debug).not.toBe(log.trace);
    log.debug('shown');
    level = undefined;
    logger.rulesChanged();
    config.load({ sources: [testTool.source({ LOG_LEVEL: 'warn' }, 'env')] });
    expect(log.isEnabled('info')).toBe(false);
    expect(log.info).toBe(log.debug);
    config.load({ sources: [testTool.source({ LOG_LEVEL: 'trace' }, 'env')] });
    log.trace('traced');
    expect(lines.filter((l) => l.logger === 'test.log.Switch').map((l) => l.message)).toEqual([
      'shown',
      'traced',
    ]);
  });

  it('[14.1.19] the method of a level is bound, so it may be passed on', async () => {
    const lines = logger.$testCapture();
    const log = logger.named('test.log.Bound');
    const { error, info } = log;
    expect(() => {
      info('detached info');
    }).not.toThrow();
    await Promise.reject(new BaseError('rejected')).catch(error);
    expect(lines.filter((l) => l.logger === 'test.log.Bound').map((l) => l.level)).toEqual([
      'info',
      'error',
    ]);
  });

  it('[14.1.20] an explicit undefined second argument is no fields and no error', () => {
    const lines = logger.$testCapture();
    const fields: Record<string, unknown> | undefined = undefined;
    logger.named('test.log.Undefined').info('no fields', fields);
    const [line] = lines.filter((l) => l.logger === 'test.log.Undefined');
    expect(line?.error).toBeUndefined();
    expect(line?.fields).toBeUndefined();
  });

  it('[14.1.21] a value that throws while it is read never makes the log call throw', () => {
    const lines = logger.$testCapture();
    const log = logger.named('test.log.Throwing');
    const getter = {
      get boom(): string {
        throw new BaseError('getter');
      },
    };
    const proxy = new Proxy(
      {},
      {
        ownKeys: () => {
          throw new BaseError('proxy');
        },
      },
    );
    const badError = new BaseError('hidden');
    Object.defineProperty(badError, 'message', {
      get: () => {
        throw new BaseError('message');
      },
    });
    expect(() => {
      log.info('getter', { getter });
      log.info('proxy', { proxy });
      log.error('bad error', badError);
    }).not.toThrow();
    logger.useStackShaper(() => {
      throw new BaseError('shaper');
    });
    expect(() => {
      log.error('shaped', new BaseError('with a stack'));
    }).not.toThrow();
    expect(lines.filter((l) => l.logger === 'test.log.Throwing').map((l) => l.message)).toEqual([
      'getter',
      'proxy',
      'bad error',
      'shaped',
    ]);
  });

  it('[14.1.22] lines a writer throws on go to the console and are counted as failed', () => {
    class Failing extends LogWriterProvider<undefined> {
      readonly formats: readonly LogFormat[] = ['json', 'text'];
      readonly native = undefined;
      static create(): LogWriterSetup<Failing> {
        return new LogWriterSetup(undefined, () => new Failing());
      }
      protected constructor() {
        super('failing', undefined);
      }
      protected write(): void {
        throw new BaseError('writer down');
      }
    }
    Failing.create().attach();
    const printed: string[] = [];
    const warn = vi.spyOn(console, 'warn').mockImplementation((text: unknown) => {
      printed.push(`warn ${String(text)}`);
    });
    const out = vi.spyOn(console, 'log').mockImplementation((text: unknown) => {
      printed.push(`log ${String(text)}`);
    });
    logger.info('first');
    logger.info('second');
    warn.mockRestore();
    out.mockRestore();
    expect(logger.status()).toEqual({ lines: 0, failed: 2 });
    expect(printed.filter((p) => p.includes('log writer failed'))).toHaveLength(1);
    expect(printed.filter((p) => p.includes('first') || p.includes('second'))).toHaveLength(2);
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
    config.load({ sources: [testTool.source({ LOG_LEVEL: 'debug' }, 'env')] });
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
      'providers',
      'no security layer',
      'application started',
      'lifecycle hook failed',
      'application stopped',
    ]);
    expect(lines[2]).toMatchObject({ level: 'warn' });
    expect(lines[4]).toMatchObject({
      level: 'error',
      logger: 'leyyo.core.Lifecycle',
      fields: { stage: 'shutdown', member: 'close' },
    });
  });

  it('[14.2.3] lines written while the application starts wait for the log setup', async () => {
    const written: string[] = [];
    @Injectable()
    class Starter {
      @OnBootstrap() boot(): void {
        logger.info('booting');
      }
    }
    ArrayWriterProvider.create(written).attach();
    config.load({ sources: [testTool.source({ LOG_FORMAT: 'text' }, 'env')] });
    const lifecycle = new Lifecycle({
      container: new Container({ classes: [Starter] }),
      registry: new Registry(),
    });
    logger.$leyyo.hold();
    logger.info('before the setup');
    expect(written).toHaveLength(0);
    logger.$leyyo.release();
    await lifecycle.start();
    await lifecycle.stop();
    expect(written[0]).toContain('before the setup');
    expect(written.some((t) => t.includes('booting'))).toBe(true);
  });
});
