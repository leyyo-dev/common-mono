import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  asl,
  BaseError,
  compileHandler,
  config,
  Container,
  defineEndpoint,
  defineHost,
  defineType,
  DeveloperError,
  DeveloperWarning,
  developerWarnings,
  Field,
  Injectable,
  Lifecycle,
  logger,
  MultipleError,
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
import { testMatch, testTool } from '@leyyo/core/testing';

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
  @Field('leyyo.core.PlainText')
  name!: string;
  @Field('leyyo.core.PlainText')
  @Pii({ mask: 'full' })
  email!: string;
  @Field('leyyo.core.PlainText')
  @Secret()
  pin!: string;
}

describe('logger', () => {
  test('[common-t835] writes lines at or above the level, with the logger name and fields', () => {
    const lines = logger.$testCapture();
    const log = logger.named('test.log.Orders').child({ module: 'orders' });
    log.debug('not written');
    log.info('order created', { orderId: 7 });
    assert.equal(log.isEnabled('debug'), false);
    assert.equal(log.isEnabled('warn'), true);
    assert.equal(lines.length, 1);
    testMatch.like(lines[0], {
      level: 'info',
      logger: 'test.log.Orders',
      message: 'order created',
      fields: { module: 'orders', orderId: 7 },
    });
    assert.ok(lines[0]?.time instanceof Date);
    assert.equal(lines[0].context, undefined);
  });

  test('[common-t836] takes the error second and the fields third; a thrown value of any kind is the error', () => {
    const lines = logger.$testCapture();
    logger.error('failed', new BaseError('Boom', { orderId: 1, $code: 'test.boom' }), { step: 2 });
    logger.warn('odd', 'just a string');
    logger.error('plain', new TypeError('bad input'));
    testMatch.like(lines[0], {
      fields: { step: 2 },
      error: { name: 'leyyo.core.BaseError', message: 'Boom', params: { orderId: 1 } },
    });
    assert.ok(lines[0]?.error?.stack?.includes('Boom') === true);
    testMatch.same(lines[1]?.error, { name: 'unknown', message: 'just a string' });
    testMatch.like(lines[2]?.error, { name: 'TypeError', message: 'bad input' });
  });

  test('[common-t837] masks DTO rules, sensitive keys, credentials and sensitive error values', () => {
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
    testMatch.same(lines[0]?.fields, {
      customer: { name: 'Ada', email: '***', pin: '***' },
      headers: { Authorization: '[Redacted]', accept: 'json' },
      note: '[Redacted]',
      cyclic: { id: 1, self: '[Circular]' },
    });
    assert.ok(!JSON.stringify(lines[1]).includes('"x"'));
    testMatch.same(lines[1]?.error?.params, { userId: 3 });
  });

  test('[common-t1974] the params under $internal are logged as params, never sent in the public JSON', () => {
    const lines = logger.$testCapture();
    try {
      const error = new BaseError('Not found', {
        orderId: 7,
        $internal: { url: 'https://orders.internal/orders/7', durationMs: 12, orderId: 8 },
      });
      const wrapper = new BaseError('Lookup failed', { step: 1 });
      wrapper.$causes.push(error);
      logger.error('lookup failed', wrapper);
      logger.error('lookup failed', error);
      // The param outside `$internal` wins.
      testMatch.same(lines[1]?.error?.params, {
        orderId: 7,
        url: 'https://orders.internal/orders/7',
        durationMs: 12,
      });
      testMatch.like(lines[0]?.error?.causes?.[0], {
        params: { orderId: 7, url: 'https://orders.internal/orders/7', durationMs: 12 },
      });
      testMatch.same(error.toPublicJSON().params, { orderId: 7 });
    } finally {
      logger.$testReset();
    }
  });

  test('[common-t1358] a message filled from a param of personal data is masked in the log, the stack and the JSON', () => {
    const lines = logger.$testCapture();
    const cause = new BaseError('Mail {{email}} bounced', { email: 'ada@example.com' });
    const error = new BaseError('User {{email}} not found', { email: 'ada@example.com' });
    error.$causes.push(cause);
    assert.equal(error.message, 'User ada@example.com not found');
    logger.error('lookup failed', error);
    const written = JSON.stringify(lines[0]);
    assert.ok(!written.includes('ada@example.com'), written);
    assert.ok(!JSON.stringify(error.toPublicJSON()).includes('ada@example.com'));
    assert.equal(
      error.toPublicJSON().message,
      `User ${String(error.toPublicJSON().params['email'])} not found`,
    );
  });

  test('[common-t1894] the public params and message are made again when a param changes, and a copy changed by its reader changes nothing', () => {
    const error = new BaseError('User {{email}} not found', { email: 'ada@example.com' });
    const first = error.toPublicJSON();
    assert.ok(!JSON.stringify(first).includes('ada@example.com'));
    (first.params as Record<string, unknown>)['email'] = 'taken@example.com';
    assert.notEqual(error.toPublicJSON().params['email'], 'taken@example.com');
    error.params['orderId'] = 7;
    error.params['email'] = 'bob@example.com';
    const second = error.toPublicJSON();
    assert.equal(second.params['orderId'], 7);
    assert.ok(!JSON.stringify(second).includes('bob@example.com'));
    assert.equal(second.message, `User ${String(second.params['email'])} not found`);
  });

  test('[common-t1627] the "Suppressed" parts of a MultipleError are masked like its items', () => {
    const lines = logger.$testCapture();
    const customer = Object.assign(new Customer(), {
      name: 'Ada',
      email: 'ada.corvelli@mail.example',
      pin: '48213-secret',
    }) as unknown as Record<string, unknown>;
    const item = new BaseError('Customer {{email}} sent pin {{pin}}', customer);
    assert.ok(item.message.includes('48213-secret'));
    const error = MultipleError.of([item, new BaseError('Second item')]);
    assert.ok(error.stack?.includes('Suppressed: ') === true);
    logger.error('batch failed', error);
    const written = JSON.stringify(lines[0]);
    assert.ok(written.includes('Suppressed: '), written);
    assert.ok(!written.includes('ada.corvelli@mail.example'), written);
    assert.ok(!written.includes('48213-secret'), written);
  });

  test('[common-t1628] an error placed in a field of a line is written with its masked message', () => {
    const lines = logger.$testCapture();
    const customer = Object.assign(new Customer(), {
      name: 'Ada',
      email: 'ada.corvelli@mail.example',
      pin: '48213-secret',
    }) as unknown as Record<string, unknown>;
    const error = new BaseError('Customer {{email}} sent pin {{pin}}', customer);
    logger.warn('retrying', { last: error, attempts: [error] });
    const written = JSON.stringify(lines[0]);
    testMatch.like(lines[0]?.fields, { last: { name: 'leyyo.core.BaseError' } });
    assert.ok(!written.includes('ada.corvelli@mail.example'), written);
    assert.ok(!written.includes('48213-secret'), written);
    assert.equal(
      (lines[0]?.fields?.['last'] as { message: string }).message,
      error.toPublicJSON().message,
    );
  });

  test('[common-t838] carries the group of the error', () => {
    const lines = logger.$testCapture();
    logger.error('mistake', new DeveloperError('test.dev', 'wrong setup'));
    logger.warn('denied', new BaseError('Forbidden', { $group: 'security' }));
    testMatch.same(
      lines.map((l) => l.error?.group),
      ['developer', 'security'],
    );
  });

  test('[common-t839] levels: the general level, the rules of a log package by name, rebuilt on change', () => {
    const lines = logger.$testCapture();
    config.load({ sources: [testTool.source({ LOG_LEVEL: 'warn' }, 'env')] });
    const levels = new Map<string, LogLevel>([['test.log.Loud', 'debug']]);
    logger.useRules({ levelOf: (name) => levels.get(name), piiKeys: () => [] });
    logger.info('root info');
    logger.named('test.log.Loud').debug('loud debug');
    logger.named('test.log.Quiet').warn('quiet warn');
    assert.equal(logger.levelOf('test.log.Loud'), 'debug');
    assert.equal(logger.levelOf('test.log.Quiet'), 'warn');
    levels.set('test.log.Quiet', 'error');
    logger.rulesChanged();
    logger.named('test.log.Quiet').warn('quiet warn again');
    testMatch.same(
      lines.map((l) => l.message),
      ['loud debug', 'quiet warn'],
    );
    assert.throws(
      () => logger.useRules({ levelOf: () => undefined, piiKeys: () => [] }),
      testMatch.error({ code: 'leyyo.core.log.already-set' }),
    );
  });

  test('[common-t1809] a call level turns on lines a logger has off, only in that call; isEnabled follows it', () => {
    const lines = logger.$testCapture();
    config.load({ sources: [testTool.source({ LOG_LEVEL: 'info' }, 'env')] });
    const VERBOSE = token<boolean>('test.log.Verbose');
    logger.useRules({
      levelOf: () => undefined,
      piiKeys: () => [],
      hasCallRules: () => true,
      callLevelOf: (name) =>
        asl.isActive && asl.find(VERBOSE) === true && name !== 'test.log.Audit'
          ? 'debug'
          : undefined,
    });
    const log = logger.named('test.log.Call');
    log.debug('outside a call');
    asl.run('http', () => {
      asl.set(VERBOSE, true);
      assert.equal(log.isEnabled('debug'), true);
      assert.equal(log.isEnabled('trace'), false);
      log.debug('in the verbose call');
      log.trace('too verbose still');
      logger.named('test.log.Audit').debug('audit left out');
    });
    asl.run('http', () => {
      assert.equal(log.isEnabled('debug'), false);
      log.debug('in another call');
    });
    testMatch.same(
      lines.map((l) => l.message),
      ['in the verbose call'],
    );
  });

  test('[common-t1810] without call rules a level that is off stays a no-op', () => {
    const callLevelOf = vi.fn(() => 'trace' as const);
    logger.useRules({
      levelOf: () => undefined,
      piiKeys: () => [],
      hasCallRules: () => false,
      callLevelOf,
    });
    const lines = logger.$testCapture();
    asl.run('http', () => {
      logger.named('test.log.NoCall').debug('never');
    });
    assert.equal(callLevelOf.mock.calls.length, 0);
    assert.equal(lines.length, 0);
  });

  test('[common-t840] the schema maps context values; personal data masked, a throwing mapping noted', () => {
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
    testMatch.same(lines[0]?.context, {
      kind: 'http',
      contextId: 4,
      contextPath: [1, 4],
      correlationId: 'corr-1',
    });
    testMatch.same(lines[0]?.mapped, { tenant: 't1', email: '[Redacted]' });
    testMatch.same(lines[1]?.problems, ['mapContext: no tenant']);
    assert.equal(lines[1]?.message, 'broken mapping');
  });

  test('[common-t1798] a mapping that reads personal data clear writes it there only; elsewhere it stays masked', () => {
    const lines = logger.$testCapture();
    const userId = token<string>('test.log.userId');
    const email = token<string>('test.log.clearEmail');
    const values = new Map<Token<unknown>, unknown>([
      [userId, 'u-7f3a'],
      [email, 'a@b.c'],
    ]);
    knownPii.add('u-7f3a');
    setCallScope({
      isActive: true,
      correlationId: 'corr-1',
      kind: 'http',
      contextId: 4,
      contextPath: [1, 4],
      run: (_kind, fn) => fn(),
      set: () => undefined,
      find: <T>(key: Token<T>) => values.get(key) as T | undefined,
      has: (key) => values.has(key),
      isPii: (key) => key === userId || key === email,
    });
    MapSchemaProvider.create()
      .schema({
        context: (read, to) => {
          to.value('user', read(userId, { isClear: true }));
          to.value('email', read(email));
        },
      })
      .attach();
    logger.info('in context', { owner: 'u-7f3a' });
    testMatch.same(lines[0]?.mapped, { user: 'u-7f3a', email: '[Redacted]' });
    testMatch.same(lines[0]?.fields, { owner: '[Redacted]' });
  });

  test('[common-t1852] a secret stays masked also where a mapping reads it clear', () => {
    const lines = logger.$testCapture();
    const apiKey = token<string>('test.log.apiKey');
    const values = new Map<Token<unknown>, unknown>([[apiKey, 'k-123']]);
    setCallScope({
      isActive: true,
      correlationId: 'corr-1',
      run: (_kind, fn) => fn(),
      set: () => undefined,
      find: <T>(key: Token<T>) => values.get(key) as T | undefined,
      has: (key) => values.has(key),
      isPii: (key) => key === apiKey,
      isSecret: (key) => key === apiKey,
    });
    MapSchemaProvider.create()
      .schema({
        context: (read, to) => {
          to.value('key', read(apiKey, { isClear: true }));
        },
      })
      .attach();
    logger.info('in context');
    testMatch.same(lines[0]?.mapped, { key: '[Redacted]' });
  });

  test('[common-t841] one writer per process, with its own text line; a failing writer never throws', () => {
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
    testMatch.same(written, ['warn warn|careful|', 'info info|user deleted|audit']);
    assert.equal(logger.status().lines, 2);
    assert.throws(() => ArrayWriterProvider.create([], false, 'second').attach(), {
      message: /already has a provider \(array\)/,
    });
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
    assert.doesNotThrow(() => {
      logger.error('still fine');
    });
  });

  test('[common-t842] the format from env, then code once; one schema; JSON never lost', () => {
    const written: string[] = [];
    ArrayWriterProvider.create(written).attach();
    config.load({ sources: [testTool.source({ LOG_FORMAT: 'json' }, 'env')] });
    assert.equal(logger.format, 'json');
    logger.info('as json', { a: 1 });
    testMatch.like(JSON.parse(written[0] ?? ''), {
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
    assert.ok(logger.schema instanceof Odd);
    logger.info('odd line');
    testMatch.like(JSON.parse(written[1] ?? ''), {
      message: 'odd line',
      problems: ['[Unserializable log line]'],
    });
    assert.throws(() => MapSchemaProvider.create().attach(), { message: /already has a provider/ });
    logger.setFormat('text');
    assert.throws(() => logger.setFormat('json'), { message: /only once/ });
    logger.info('as text');
    assert.match(written[2] ?? '', /INFO {3}as text$/);
  });

  test('[common-t2017] a writer that reads a line twice gets the same json and text, made once (server-532)', () => {
    const seen: unknown[] = [];
    class Twice extends LogWriterProvider<undefined> {
      readonly formats: readonly LogFormat[] = ['json', 'text'];
      readonly native = undefined;
      static create(): LogWriterSetup<Twice> {
        return new LogWriterSetup(undefined, () => new Twice());
      }
      protected constructor() {
        super('twice', undefined);
      }
      protected write(line: LogLine): void {
        const json = line.json();
        assert.equal(line.json(), json, 'the same object');
        const text = line.text();
        assert.equal(line.text(), text);
        seen.push(json, text);
      }
    }
    Twice.create().attach();
    logger.info('read twice', { a: 1 });
    testMatch.like(seen[0], { message: 'read twice', fields: { a: 1 } });
    assert.match(String(seen[1]), /read twice/);
  });

  test('[common-t843] an unsupported format fails at start on a server; on a developer machine text is written', () => {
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
    assert.throws(
      () => {
        logger.verify();
      },
      testMatch.error({
        code: 'leyyo.core.log.unsupported',
        message: 'log writer "elastic" cannot write json in schema "leyyo"',
        params: { writer: 'elastic', format: 'json', schema: 'leyyo' },
      }),
    );
    config.$testReset();
    config.load({ sources: [testTool.source({ LOG_FORMAT: 'json', IS_LOCAL: 'true' }, 'env')] });
    assert.doesNotThrow(() => {
      logger.verify();
    });
  });

  test('[common-t844] lazy fields run only when the line is written; a throwing one is noted', () => {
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
    assert.equal(calls, 1);
    testMatch.same(lines[0]?.fields, { heavy: 'x' });
    testMatch.same(lines[1]?.problems, ['fields: no dump']);
  });

  test('[common-t845] the text line: one line per record, line breaks of values escaped', () => {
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
    assert.equal(
      text,
      '14:03:12.345  WARN   Orders  saved\\nFAKE LINE  note="a\\r\\nb" id=7  labels.tenant=t1  3ms  http#4·ab12cd34',
    );
    assert.equal(text.split('\n').length, 1);
  });

  test('[common-t846] @InjectLogger names the logger after the class', () => {
    @Fqn('test.log.Injected')
    class Injected {
      @InjectLogger()
      accessor log!: Logger;
    }
    assert.equal(new Injected().log.name, 'test.log.Injected');
  });

  test('[common-t1376] before the config loads, a line is masked with LOG_PII_KEYS of the process too', () => {
    const lines = logger.$testCapture();
    const saved = process.env['LOG_PII_KEYS'];
    onTestFinished(() => {
      if (saved === undefined) {
        Reflect.deleteProperty(process.env, 'LOG_PII_KEYS');
      } else {
        process.env['LOG_PII_KEYS'] = saved;
      }
    });
    process.env['LOG_PII_KEYS'] = 'iban, taxNo';
    config.$testReset();
    logger.info('early', { iban: 'TR00', taxNo: '123', city: 'Izmir' });
    const fields = lines.find((l) => l.message === 'early')?.fields as Record<string, unknown>;
    assert.notEqual(fields['iban'], 'TR00');
    assert.notEqual(fields['taxNo'], '123');
    assert.equal(fields['city'], 'Izmir');
  });

  test('[common-t1626] LOG_PII_KEYS takes keys separated by ; or , before and after the config loads', () => {
    const lines = logger.$testCapture();
    const saved = process.env['LOG_PII_KEYS'];
    onTestFinished(() => {
      if (saved === undefined) {
        Reflect.deleteProperty(process.env, 'LOG_PII_KEYS');
      } else {
        process.env['LOG_PII_KEYS'] = saved;
      }
    });
    const values = { iban: 'TR00', taxNo: '123', vatId: 'V9', city: 'Izmir' };
    process.env['LOG_PII_KEYS'] = 'iban; taxNo, vatId';
    config.$testReset();
    logger.info('early', values);
    for (const list of ['iban;taxNo;vatId', 'iban,taxNo,vatId', 'iban, taxNo; vatId']) {
      config.$testReset();
      config.load({ sources: [testTool.source({ LOG_PII_KEYS: list }, 'env')] });
      logger.info(list, values);
      const keys = logger
        .piiKeys()
        .filter((k) => k.source === 'env')
        .map((k) => k.key);
      testMatch.same(keys, ['iban', 'taxno', 'vatid']);
    }
    assert.equal(lines.length, 4);
    for (const line of lines) {
      testMatch.same(line.fields, {
        iban: '[Redacted]',
        taxNo: '[Redacted]',
        vatId: '[Redacted]',
        city: 'Izmir',
      });
    }
  });

  test('[common-t847] PII keys: built in, env, code and the rules of a log package', () => {
    const lines = logger.$testCapture();
    config.load({ sources: [testTool.source({ LOG_PII_KEYS: 'iban' }, 'env')] });
    logger.addPiiKeys(['Nickname']);
    logger.useRules({ levelOf: () => undefined, piiKeys: () => ['birthDate'] });
    logger.info('keys', {
      nickname: 'ada77',
      iban: 'TR00',
      birthDate: '1990-01-01',
      password: 'x',
      email: 'ann@mail.example',
      phone: '+90 532 123 45 67',
      name: 'Ada',
    });
    const line = lines.find((l) => l.message === 'keys');
    testMatch.same(line?.fields, {
      nickname: '[Redacted]',
      iban: '[Redacted]',
      birthDate: '[Redacted]',
      password: '[Redacted]',
      email: 'a***@mail.example',
      phone: '*************5 67',
      name: 'Ada',
    });
    const sources = new Map(logger.piiKeys().map((k) => [k.key, k.source]));
    testMatch.same(
      [
        sources.get('password'),
        sources.get('iban'),
        sources.get('nickname'),
        sources.get('birthdate'),
      ],
      ['builtin', 'env', 'code', 'rules'],
    );
    assert.equal(sources.get('email'), 'builtin');
  });

  test('[common-t848] values once seen as personal data are masked bare too, but not numbers', () => {
    const lines = logger.$testCapture();
    knownPii.$testReset();
    class Signup {
      @Field('leyyo.core.PlainText')
      @Pii()
      email!: string;
      @Field('leyyo.core.PlainText')
      @Pii()
      pin!: string;
    }
    parseInput({ email: 'ada@example.com', pin: '48213' }, Signup);
    logger.info('bare', { contact: 'ada@example.com', code: '48213', other: 'Corvelli Strada' });
    testMatch.same(lines[0]?.fields, {
      contact: '[Redacted]',
      code: '48213',
      other: 'Corvelli Strada',
    });
  });

  test('[common-t1298] personal data seen in a call masks the logs of that call only', () => {
    const lines = logger.$testCapture();
    class Signup {
      @Field('leyyo.core.PlainText')
      @Pii()
      name!: string;
    }
    asl.run('http', () => {
      parseInput({ name: 'Ada Corvelli' }, Signup);
      logger.info('in the call', { note: 'Ada Corvelli' });
      asl.fork('job', () => {
        logger.info('in a fork of the call', { note: 'Ada Corvelli' });
      });
    });
    asl.run('http', () => {
      logger.info('in another call', { note: 'Ada Corvelli' });
    });
    logger.info('outside a call', { note: 'Ada Corvelli' });
    testMatch.same(
      lines.map((line) => line.fields?.['note']),
      ['[Redacted]', '[Redacted]', 'Ada Corvelli', 'Ada Corvelli'],
    );
    assert.equal(knownPii.size, 0);
  });

  test('[common-t1299] personal data seen outside a call or at the startup masks every call', () => {
    const lines = logger.$testCapture();
    class Settings {
      @Field('leyyo.core.PlainText')
      @Secret()
      apiKey!: string;
    }
    parseInput({ apiKey: 'sk-outside-1' }, Settings);
    asl.run('app', () => {
      parseInput({ apiKey: 'sk-startup-2' }, Settings);
    });
    asl.run('http', () => {
      logger.info('in a call', { first: 'sk-outside-1', second: 'sk-startup-2' });
    });
    testMatch.same(lines[0]?.fields, { first: '[Redacted]', second: '[Redacted]' });
    assert.equal(knownPii.size, 2);
  });

  test('[common-t849] values are cut to the limits and the line is marked truncated', () => {
    const lines = logger.$testCapture();
    logger.setLimits({ maxString: 5, maxItems: 2, maxKeys: 2 });
    assert.throws(() => logger.setLimits({ maxDepth: 3 }), { message: /only once/ });
    logger.info('big', { text: 'abcdefgh', list: [1, 2, 3, 4] });
    logger.info('wide', { a: 1, b: 2, c: 3 });
    logger.info('small', { a: 1 });
    testMatch.same(lines[0]?.fields, { text: 'abcde…[+3 chars]', list: [1, 2, '[+2 more]'] });
    assert.equal(lines[0]?.truncated, true);
    testMatch.same(lines[1]?.fields, { a: 1, b: 2, '…': '[+1 keys]' });
    assert.equal(lines[2]?.truncated, undefined);
  });

  test('[common-t850] an error logged twice is short the second time; causes and aggregates are written', () => {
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
    testMatch.same(lines[1]?.error?.causes, [
      { name: 'leyyo.core.BaseError', message: 'db down', alreadyLogged: true },
    ]);
    testMatch.same(lines[2]?.error, {
      name: 'leyyo.core.BaseError',
      message: 'db down',
      alreadyLogged: { logger: 'test.log.Repo', count: 2 },
    });
    testMatch.same(lines[3]?.error?.causes, [
      { name: 'Error', message: 'inner' },
      { name: 'unknown', message: 'text cause' },
    ]);
    testMatch.same(
      lines[4]?.error?.items?.map((i) => i.message),
      ['a', 'b'],
    );
    assert.ok(!Object.keys(root).includes(String(ERROR_LOGGED)));
  });

  test('[common-t1875] a cause that holds errors is followed by them, each with its code and params', () => {
    const lines = logger.$testCapture();
    const refusals = MultipleError.of(
      [
        new DeveloperError('test.log.store-refused', 'the store would be memory', {
          fix: 'attach a store',
        }),
        new DeveloperError('test.log.lock-refused', 'the locks would be memory', {
          fix: 'attach a lock store',
        }),
      ],
      'The stores cannot start',
    );
    class HookFailedError extends BaseError {}
    logger.error('start failed', HookFailedError.from(refusals, 'verify hook failed'));
    const causes = lines[0]?.error?.causes ?? [];
    testMatch.same(
      causes.map((c) => [c.name, c.code]),
      [
        ['leyyo.core.MultipleError', undefined],
        ['leyyo.core.DeveloperError', 'test.log.store-refused'],
        ['leyyo.core.DeveloperError', 'test.log.lock-refused'],
      ],
    );
    assert.equal(causes[1]?.params?.['fix'], 'attach a store');
    assert.equal(causes[2]?.params?.['fix'], 'attach a lock store');
  });

  test('[common-t1820] a wrapped node:net error keeps its safe fields in the causes entry; the rest stays sensitive', () => {
    const lines = logger.$testCapture();
    const net = Object.assign(new Error('connect ECONNREFUSED 10.0.3.7:5432'), {
      code: 'ECONNREFUSED',
      errno: -61,
      syscall: 'connect',
      address: '10.0.3.7',
      port: 5432,
      path: '/home/someone/upload.csv',
      query: 'SELECT * FROM users WHERE token = $1',
      info: { detail: 'kept out' },
    });
    class DbDownError extends BaseError {}
    const wrapped = DbDownError.from(net, 'the database cannot be reached');
    logger.error('save failed', wrapped);
    testMatch.same(lines[0]?.error?.causes, [
      {
        name: 'Error',
        message: 'connect ECONNREFUSED 10.0.3.7:5432',
        fields: {
          code: 'ECONNREFUSED',
          errno: -61,
          syscall: 'connect',
          address: '10.0.3.7',
          port: 5432,
        },
      },
    ]);
    // Never in the params, so never in an answer; still in sensitive, as before.
    assert.equal(lines[0]?.error?.params, undefined);
    assert.equal(wrapped.toPublicJSON().params['code'], undefined);
    testMatch.like(wrapped.sensitive, {
      code: 'ECONNREFUSED',
      path: '/home/someone/upload.csv',
      query: 'SELECT * FROM users WHERE token = $1',
    });
    const first = lines[0];
    assert.ok(first !== undefined);
    const text = renderText(first);
    assert.ok(
      text.includes(
        'caused by: Error: connect ECONNREFUSED 10.0.3.7:5432 (code=ECONNREFUSED errno=-61 syscall=connect address=10.0.3.7 port=5432)',
      ),
      text,
    );
  });

  test('[common-t1821] a native error logged as it is writes its safe fields; a leyyo error has none', () => {
    const lines = logger.$testCapture();
    const dns = Object.assign(new Error('getaddrinfo ENOTFOUND db.internal'), {
      code: 'ENOTFOUND',
      syscall: 'getaddrinfo',
      hostname: 'db.internal',
      headers: { authorization: 'Bearer abcdefghijklmnopqrstuvwxyz' },
    });
    logger.error('lookup failed', dns);
    logger.error('plain', new BaseError('boom'));
    testMatch.same(lines[0]?.error?.fields, {
      code: 'ENOTFOUND',
      syscall: 'getaddrinfo',
      hostname: 'db.internal',
    });
    assert.equal(lines[1]?.error?.fields, undefined);
  });

  test('[common-t1822] a cause raised inside Node keeps its first node: frames in the stack', () => {
    const net = new Error('connect ECONNREFUSED 10.0.3.7:5432');
    net.stack = [
      'Error: connect ECONNREFUSED 10.0.3.7:5432',
      '    at TCPConnectWrap.afterConnect [as oncomplete] (node:net:1611:16)',
      '    at TCPConnectWrap.callbackTrampoline (node:internal/async_hooks:130:17)',
      '    at a (node:internal/a:1:1)',
      '    at b (node:internal/b:1:1)',
    ].join('\n');
    const stack = BaseError.from(net, 'the database cannot be reached').stack ?? '';
    const section = stack.split('\nCaused by: ')[1] ?? '';
    assert.ok(section.includes('(node:net:1611:16)'), stack);
    assert.ok(section.includes('(node:internal/a:1:1)'), stack);
    assert.ok(!section.includes('(node:internal/b:1:1)'), stack);
    // A cause with frames of its own still drops the node: ones.
    const own = new Error('own');
    own.stack = ['Error: own', '    at f (/srv/app/f.js:1:1)', '    at g (node:net:1:1)'].join(
      '\n',
    );
    const ownSection = (BaseError.from(own).stack ?? '').split('\nCaused by: ')[1] ?? '';
    assert.ok(ownSection.includes('/srv/app/f.js:1:1'), ownSection);
    assert.ok(!ownSection.includes('node:net'), ownSection);
  });

  test('[common-t851] stacks are written as they are, or shaped by a stack package', () => {
    const lines = logger.$testCapture();
    const error = new BaseError('boom');
    error.stack = ['BaseError: boom', '    at /srv/app/src/main.ts:3:1'].join('\n');
    logger.error('failed', error);
    assert.equal(lines[0]?.error?.stack, error.stack);
    logger.useStackShaper((stack) => stack.replaceAll('/srv/app/src/', '~/'));
    // An error is written with its stack once; a new one shows the shaping.
    const again = new BaseError('boom');
    again.stack = error.stack;
    logger.error('failed again', again);
    assert.equal(lines[1]?.error?.stack, ['BaseError: boom', '    at ~/main.ts:3:1'].join('\n'));
    assert.throws(
      () => logger.useStackShaper((stack) => stack),
      testMatch.error({ code: 'leyyo.core.log.already-set' }),
    );
  });

  test('[common-t852] a level that is off is one empty function, switched by OTA and the config', () => {
    const log = logger.named('test.log.Switch');
    // A switch is built on its first use after a change; isEnabled builds it.
    const built = (): typeof log => {
      log.isEnabled('info');
      return log;
    };
    // The default level is info: trace and debug share the empty method, info writes.
    assert.equal(built().debug, log.trace);
    assert.notEqual(log.info, log.debug);
    const lines = logger.$testCapture();
    log.debug('hidden');
    let level: LogLevel | undefined = 'debug';
    logger.useRules({
      levelOf: (name) => (name === 'test.log.Switch' ? level : undefined),
      piiKeys: () => [],
    });
    logger.rulesChanged();
    assert.notEqual(built().debug, log.trace);
    log.debug('shown');
    level = undefined;
    logger.rulesChanged();
    config.load({ sources: [testTool.source({ LOG_LEVEL: 'warn' }, 'env')] });
    assert.equal(log.isEnabled('info'), false);
    assert.equal(log.info, log.debug);
    config.load({ sources: [testTool.source({ LOG_LEVEL: 'trace' }, 'env')] });
    log.trace('traced');
    testMatch.same(
      lines.filter((l) => l.logger === 'test.log.Switch').map((l) => l.message),
      ['shown', 'traced'],
    );
  });

  test('[common-t853] the method of a level is bound, so it may be passed on', async () => {
    const lines = logger.$testCapture();
    const log = logger.named('test.log.Bound');
    const { error, info } = log;
    assert.doesNotThrow(() => {
      info('detached info');
    });
    await Promise.reject(new BaseError('rejected')).catch(error);
    testMatch.same(
      lines.filter((l) => l.logger === 'test.log.Bound').map((l) => l.level),
      ['info', 'error'],
    );
  });

  test('[common-t854] an explicit undefined second argument is no fields and no error', () => {
    const lines = logger.$testCapture();
    const fields: Record<string, unknown> | undefined = undefined;
    logger.named('test.log.Undefined').info('no fields', fields);
    const [line] = lines.filter((l) => l.logger === 'test.log.Undefined');
    assert.equal(line?.error, undefined);
    assert.equal(line?.fields, undefined);
  });

  test('[common-t855] a value that throws while it is read never makes the log call throw', () => {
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
    assert.doesNotThrow(() => {
      log.info('getter', { getter });
      log.info('proxy', { proxy });
      log.error('bad error', badError);
    });
    logger.useStackShaper(() => {
      throw new BaseError('shaper');
    });
    assert.doesNotThrow(() => {
      log.error('shaped', new BaseError('with a stack'));
    });
    testMatch.same(
      lines.filter((l) => l.logger === 'test.log.Throwing').map((l) => l.message),
      ['getter', 'proxy', 'bad error', 'shaped'],
    );
  });

  test('[common-t856] lines a writer throws on go to the console and are counted as failed', () => {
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
    testMatch.same(logger.status(), { lines: 0, failed: 2 });
    assert.equal(printed.filter((p) => p.includes('log writer failed')).length, 1);
    assert.equal(printed.filter((p) => p.includes('first') || p.includes('second')).length, 2);
  });

  test('[common-t857] known personal data keeps neither huge values nor plain words, and is capped in size', () => {
    knownPii.$testReset();
    knownPii.add('x'.repeat(1_000_000));
    assert.equal(knownPii.has('x'.repeat(1_000_000)), false);
    knownPii.add('error');
    knownPii.add('internal');
    assert.equal(knownPii.has('error'), false);
    assert.equal(knownPii.has('internal'), false);
    knownPii.add('ada@example.com');
    assert.equal(knownPii.has('ada@example.com'), true);
    for (let i = 0; i < 10_000; i++) {
      knownPii.add(`${'p'.repeat(200)}-${String(i)}@x`);
    }
    assert.ok(knownPii.size <= 10_000);
    assert.ok(knownPii.bytes <= 1_048_576);
    assert.equal(knownPii.has(`${'p'.repeat(200)}-9999@x`), true);
    assert.equal(knownPii.has('ada@example.com'), false);
  });

  test('[common-t858] named gives the same logger for the same name or target, so a write makes none', () => {
    const first = logger.named('test.log.Same');
    assert.equal(logger.named('test.log.Same'), first);
    assert.notEqual(logger.named('test.log.Other'), first);
    class Owner {
      readonly id = 'owner';
    }
    const owner = new Owner();
    assert.equal(logger.named(Owner), logger.named(Owner));
    assert.equal(logger.named(owner), logger.named(owner));
    assert.equal(logger.named(owner).name, 'Owner');
    const child = logger.child({ module: 'same' });
    assert.equal(child.named('test.log.Same'), child.named('test.log.Same'));
    assert.notEqual(child.named('test.log.Same'), first);
  });

  test('[common-t859] masks credentials inside a text and keys that end with a key word', () => {
    const lines = logger.$testCapture();
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZGEifQ.c2lnbmF0dXJl';
    logger.info('retried', {
      note: `retried with Basic dmVsbzpodW50ZXIy and ${jwt} then Bearer abcdefghijklmnop1234`,
      plain: 'the Basic plan, the Bearer of bad news, Basic information',
      apiToken: 'kp_live_51',
      session_token: 's1',
      dbPassword: 'p',
      'x-client-secret': 'c',
      tokenCount: 3,
    });
    testMatch.same(lines[0]?.fields, {
      note: 'retried with Basic [Redacted] and [Redacted] then Bearer [Redacted]',
      plain: 'the Basic plan, the Bearer of bad news, Basic information',
      apiToken: '[Redacted]',
      session_token: '[Redacted]',
      dbPassword: '[Redacted]',
      'x-client-secret': '[Redacted]',
      tokenCount: 3,
    });
  });
});

const hostDef = defineHost({ fqn: 'test.log.Controller', context: 'http' });
const Host = hostDef.factory(() => hostDef.decorate());
const getDef = defineEndpoint<string>({ fqn: 'test.log.Get', context: 'http' });
const Get = getDef.factory((path: string) => getDef.decorate(path));

@Host()
class LogController {
  @Get('/crash')
  crash(): never {
    throw new DeveloperError('test.log.crash', 'crashed');
  }

  @Get('/refuse')
  refuse(): never {
    throw new BaseError('Not here', { $status: 404 });
  }

  @Get('/invalid')
  invalid(): never {
    throw new BaseError('Not valid', { $status: 422 });
  }

  @Get('/ok')
  ok(): string {
    return 'fine';
  }
}

describe('what the core logs', () => {
  const plan = (member: string) =>
    compileHandler(LogController, member, {
      container: new Container({ classes: [LogController] }),
    });

  test('[common-t860] a 5xx call at error, a 4xx call at debug, every call with its duration', async () => {
    const lines = logger.$testCapture();
    config.load({ sources: [testTool.source({ LOG_LEVEL: 'debug' }, 'env')] });
    await plan('crash').invoke(undefined);
    await plan('refuse').invoke(undefined);
    await plan('ok').invoke(undefined);
    const failed = lines.find((l) => l.message === 'handler failed');
    testMatch.like(failed, {
      level: 'error',
      logger: 'LogController',
      error: { code: 'test.log.crash', group: 'developer' },
      fields: { context: 'http', status: 500 },
    });
    assert.equal(lines.find((l) => l.message === 'handler refused the call')?.level, 'debug');
    const durations = lines.filter((l) => l.message === 'handler finished');
    assert.equal(durations.length, 3);
    assert.ok((durations[0]?.durationMs ?? -1) >= 0);
  });

  test('[common-t1973] the line of a finished call has the status of a failure', async () => {
    const lines = logger.$testCapture();
    config.load({ sources: [testTool.source({ LOG_LEVEL: 'debug' }, 'env')] });
    await plan('crash').invoke(undefined);
    await plan('refuse').invoke(undefined);
    const durations = lines.filter((l) => l.message === 'handler finished');
    // Every line at the level of its duration kind (quick calls: debug), a failure with its status.
    testMatch.same(
      durations.map((l) => [l.level, l.fields?.['target'], l.fields?.['status']]),
      [
        ['debug', 'LogController.crash', 500],
        ['debug', 'LogController.refuse', 404],
      ],
    );
  });

  test('[common-t2095] on the defaults a 404 or a 422 writes nothing at info; a 5xx still writes its error line', async () => {
    const lines = logger.$testCapture();
    config.load({ sources: [testTool.source({ LOG_LEVEL: 'info' }, 'env')] });
    await plan('refuse').invoke(undefined);
    await plan('invalid').invoke(undefined);
    testMatch.same(lines, []);
    await plan('crash').invoke(undefined);
    testMatch.same(
      lines.map((l) => [l.level, l.message, l.fields?.['status']]),
      [['error', 'handler failed', 500]],
    );
  });

  test('[common-t861] the lifecycle logs its start, its stop and a failing stop hook', async () => {
    const lines = logger.$testCapture();
    @Injectable()
    class Closer {
      @OnShutdown()
      close(): void {
        throw new BaseError('close failed');
      }
    }
    // A handler that is not @Public: without a security layer the start warns about it.
    plan('ok');
    const container = new Container({ classes: [Closer] });
    const lifecycle = new Lifecycle({ container, registry: new Registry() });
    await lifecycle.start();
    await lifecycle.stop();
    testMatch.same(
      lines.map((l) => l.message),
      [
        'config loaded',
        'providers',
        'developer warning',
        'application started',
        'lifecycle hook failed',
        'application stopped',
      ],
    );
    testMatch.like(lines[2], { level: 'warn', error: { code: 'leyyo.core.security.none' } });
    testMatch.like(lines[4], {
      level: 'error',
      logger: 'leyyo.core.Lifecycle',
      fields: { stage: 'shutdown', member: 'close' },
    });
  });

  test('[common-t862] lines written while the application starts wait for the log setup', async () => {
    const written: string[] = [];
    @Injectable()
    class Starter {
      @OnBootstrap()
      boot(): void {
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
    assert.equal(written.length, 0);
    logger.$leyyo.release();
    await lifecycle.start();
    await lifecycle.stop();
    assert.ok(written[0]?.includes('before the setup') === true);
    assert.equal(
      written.some((t) => t.includes('booting')),
      true,
    );
  });
});

defineType({
  name: 'test.log.Frame',
  apply: (value, _args, ctx) => (typeof value === 'string' ? value : ctx.fail('Frame', value)),
  mask: (value) => `${String(value).slice(0, 3)}***`,
});

/**
 * The case of the site: a masked type on `frame`, a PII rule on the items of `spares`. A class
 * without an index signature is no `LogFields` for TypeScript, so the tests cast it, as a value
 * typed `any` (parsed JSON, plain JavaScript) reaches the logger.
 */
class Bike {
  @Field('leyyo.core.PlainText')
  model!: string;
  @Field('test.log.Frame')
  frame!: string;
  @Field('string[]')
  @Pii.items({ mask: 'partial' })
  spares!: string[];
}

const BIKE_MASKED = { model: 'Fixie', frame: 'WTU***', spares: ['******0001'] };

function bikeOf(): Record<string, unknown> {
  return parseInput<Bike>(
    { model: 'Fixie', frame: 'WTU123456', spares: ['TRK-000001'] },
    Bike,
  ) as unknown as Record<string, unknown>;
}

describe('fields given as a DTO', () => {
  test('[common-t1419] a DTO given as the fields is masked by its class, as under a key; also as fixed fields of child', () => {
    const lines = logger.$testCapture();
    const bike = bikeOf();
    logger.info('direct', bike);
    logger.info('wrapped', { bike });
    logger.info('lazy', () => bike);
    logger.child(bike).info('child', { extra: 1 });
    testMatch.same(lines[0]?.fields, BIKE_MASKED);
    testMatch.same(lines[1]?.fields, { bike: BIKE_MASKED });
    testMatch.same(lines[2]?.fields, BIKE_MASKED);
    testMatch.same(lines[3]?.fields, { ...BIKE_MASKED, extra: 1 });
  });

  test('[common-t1420] a DTO given as the fields stays masked through a writer and in a line held before the config loads', () => {
    const written: string[] = [];
    const saved = process.env['LOG_PII_KEYS'];
    onTestFinished(() => {
      if (saved === undefined) {
        Reflect.deleteProperty(process.env, 'LOG_PII_KEYS');
      } else {
        process.env['LOG_PII_KEYS'] = saved;
      }
    });
    process.env['LOG_PII_KEYS'] = 'model';
    ArrayWriterProvider.create(written).attach();
    logger.$leyyo.hold();
    logger.info('held', bikeOf());
    logger.$leyyo.release();
    config.load({ sources: [testTool.source({ LOG_FORMAT: 'json' }, 'env')] });
    logger.info('written', bikeOf());
    assert.equal(written.length, 2);
    for (const line of written) {
      assert.equal(line.includes('WTU123456'), false);
      assert.equal(line.includes('TRK-000001'), false);
    }
    testMatch.like(JSON.parse(written[1] ?? ''), { fields: BIKE_MASKED });
    // The held line was built before the config: masked with LOG_PII_KEYS of the process too.
    assert.equal(written[0]?.includes('Fixie'), false);
  });

  test('[common-t1421] plain objects as fields keep their behaviour: merged with child fields, later keys win, child fields fixed', () => {
    const lines = logger.$testCapture();
    const fixed = { module: 'orders', step: 1 };
    const log = logger.child(fixed);
    fixed.step = 2;
    log.info('plain', { step: 3, password: 'p4ss', city: 'Izmir' });
    log.info('none');
    log.info('not an object', () => 'text' as never);
    testMatch.same(lines[0]?.fields, {
      module: 'orders',
      step: 3,
      password: '[Redacted]',
      city: 'Izmir',
    });
    testMatch.same(lines[1]?.fields, { module: 'orders', step: 1 });
    testMatch.same(lines[2]?.fields, { module: 'orders', step: 1 });
  });

  test('[common-t1422] error params given as a DTO are masked by its class in the line and in the public JSON, also when wrapping', () => {
    const lines = logger.$testCapture();
    const bike = bikeOf();
    const error = new BaseError('Bike refused', bike);
    const wrapped = BaseError.from(new TypeError('inner'), 'Bike refused', bike);
    logger.error('refused', error);
    logger.error('wrapped', wrapped);
    testMatch.like(lines[0]?.error?.params, BIKE_MASKED);
    testMatch.like(lines[1]?.error?.params, BIKE_MASKED);
    testMatch.like(error.toPublicJSON().params, BIKE_MASKED);
    // The code that throws still reads the values as they are.
    assert.equal(error.params['frame'], 'WTU123456');
  });

  test('[common-t1423] the params of a developer warning given as a DTO are masked by its class', () => {
    const lines = logger.$testCapture();
    developerWarnings.emit(new DeveloperWarning('test.log.bike', 'bike', bikeOf()));
    testMatch.like(lines[0]?.error?.params, BIKE_MASKED);
  });

  test('[common-t2172] a buffer is logged as its size, never walked', () => {
    const lines = logger.$testCapture();
    const started = performance.now();
    logger.info('upload', {
      file: Buffer.alloc(30_000_000),
      part: new Uint16Array(4),
      raw: new ArrayBuffer(16),
    });
    assert.ok(performance.now() - started < 500);
    testMatch.same(lines[0]?.fields, {
      file: '[Bytes: 30000000]',
      part: '[Bytes: 8]',
      raw: '[Bytes: 16]',
    });
  });

  test('[common-t2173] promise.catch(log.error) keeps the line in both formats, its params masked', async () => {
    for (const format of ['json', 'text']) {
      const written: string[] = [];
      config.$testReset();
      config.load({ sources: [testTool.source({ LOG_FORMAT: format }, 'env')] });
      ArrayWriterProvider.create(written).attach();
      const { error } = logger.named('test.log.Catch');
      await Promise.reject(new BaseError('rejected', { password: 'hunter2' })).catch(error);
      error('with text', new Error('plain'));
      assert.equal(written.length, 2, format);
      assert.ok(written[0]?.includes('rejected') === true, String(written[0]));
      assert.ok(!written[0].includes('hunter2'), written[0]);
      logger.$testReset();
    }
  });

  test('[common-t2174] a DTO inside an instance of another class is masked too', () => {
    class Envelope {
      constructor(
        readonly bike: unknown,
        readonly more: unknown[],
      ) {}
    }
    const lines = logger.$testCapture();
    logger.info('wrapped', { envelope: new Envelope(bikeOf(), [bikeOf()]) });
    logger.info('plain', { bike: bikeOf() });
    const masked = (lines[1]?.fields as { bike: unknown }).bike;
    testMatch.same(lines[0]?.fields, { envelope: { bike: masked, more: [masked] } });
  });
});
