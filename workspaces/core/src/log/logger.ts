import { CommonConfig } from '../config/common.ts';
import { config } from '../config/engine.ts';
import { DeveloperError } from '../errors/base.error.ts';
import type { DurationKind } from '../handler/duration.ts';
import { callScope } from '../handler/scope.ts';
import { nameOf } from '../registry/fqn.ts';
import { LogConfig } from './config.ts';
import { isLevelOn, LogLevelItems, type LineLevel, type LogLevel } from './level.ts';
import { ConsoleProvider, LogProvider, type LogLine } from './provider.ts';
import type { LogContext, LogFormat, LogRecord } from './record.ts';
import { LeyyoSchema, LogSchema, type ContextReader } from './schema.ts';
import { renderText } from './text.ts';
import { REDACTED, toLogFields, toLoggedError } from './value.ts';

/** Fields of a log line: small values (ids, counts, flags). */
export type LogFields = Readonly<Record<string, unknown>>;

/** Fields, or a function that gives them only when the line is really written. */
export type LazyFields = LogFields | (() => LogFields);

/** What a named logger is named after: a name, or a class, function or object (its FQN or name). */
export type LoggerTarget = string | object;

/** Where a level rule comes from; later ones win: default < env < code < OTA. */
export type LevelSource = 'default' | 'env' | 'code' | 'ota';

/** One level rule, e.g. `com.acme.orders.*` → `debug` from OTA. */
export interface LevelRule {
  /** `*`, a name, or a prefix ending with `.*`. */
  readonly key: string;
  readonly level: LogLevel;
  readonly source: LevelSource;
}

/** The level a logger name gets, and the rule it comes from. */
export interface LevelMatch {
  readonly level: LogLevel;
  /** The key of the rule; `*` for the general level. */
  readonly matchedBy: string;
  readonly source: LevelSource;
}

/** A level patch: a level sets a rule, `null` removes the rule of this layer. */
export type LevelPatch = Readonly<Record<string, LogLevel | null>>;

/** Who changes the levels through OTA, written to the log line of the change. */
export interface OtaChange {
  readonly actor: string;
  readonly reason?: string;
}

/** What the logger has done so far. */
export interface LogStatus {
  /** Lines handed to the providers. */
  readonly lines: number;
}

interface LogState {
  providers: LogProvider[];
  isDefaultProviders: boolean;
  readonly schemas: Map<string, LogSchema>;
  /** The default schema, also when `leyyo` was never defined. */
  readonly base: LogSchema;
  format: LogFormat | undefined;
  schema: LogSchema | undefined;
  readonly codeLevels: Map<string, LogLevel>;
  readonly otaLevels: Map<string, LogLevel>;
  /** Raised on every change of the rules; the cache below is valid for one version. */
  version: number;
  cache: { version: number; settings: LogConfig | undefined; rules: Map<string, LevelRule> };
  readonly thresholds: Map<string, LogLevel>;
  /** Lines kept back while the application starts (see `hold`). */
  held: LogRecord[] | undefined;
  readonly warned: Set<string>;
  readonly fallback: ConsoleProvider;
  lines: number;
}

const NO_ERROR = Symbol('no-error');
const MAX_HELD = 1000;
const LEVEL_KEY = /^(\*|[^*\s]+\.\*|[^*\s]+)$/;

const DURATION_LEVELS: Readonly<Record<DurationKind, LineLevel>> = {
  expected: 'debug',
  info: 'info',
  warn: 'warn',
  error: 'error',
};

/**
 * Writes log lines: `log.info('order created', { orderId })`,
 * `log.error('save failed', err, { orderId })`. The message is always a fixed text; fields may
 * be a function that runs only when the line is written. Every line is built once and masked
 * (`@Pii`, `@Secret`, sensitive keys), then handed to every provider that takes it. Get one with
 * `logger.named(...)`.
 */
export class Logger {
  readonly #state: LogState;
  readonly #target: LoggerTarget | undefined;
  readonly #fields: LogFields;
  readonly #tags: readonly string[];

  /** @internal */
  constructor(
    state: LogState,
    target: LoggerTarget | undefined,
    fields: LogFields,
    tags: readonly string[],
  ) {
    this.#state = state;
    this.#target = target;
    this.#fields = fields;
    this.#tags = tags;
  }

  /** The name of the logger, read when it is needed (FQNs are never cached). */
  get name(): string | undefined {
    const target = this.#target;
    if (target === undefined) {
      return undefined;
    }
    return typeof target === 'string' ? target : nameOf(target);
  }

  /** A logger named after a class, a function, an object or a plain name; it keeps fields and tags. */
  named(target: LoggerTarget): Logger {
    return new Logger(this.#state, target, this.#fields, this.#tags);
  }

  /** A logger that adds fixed fields to every line, e.g. `{ module: 'billing' }`; never per-call values. */
  child(fields: LogFields): Logger {
    return new Logger(this.#state, this.#target, { ...this.#fields, ...fields }, this.#tags);
  }

  /** A logger whose lines carry tags, e.g. `audit`; providers can take or leave them by tag. */
  tagged(...tags: string[]): Logger {
    return new Logger(this.#state, this.#target, this.#fields, [...this.#tags, ...tags]);
  }

  /** Whether a line of the level is written; check it before preparing several lines. */
  isEnabled(level: LineLevel): boolean {
    return isLevelOn(level, this.#threshold());
  }

  /** Writes at `trace`: very detailed flow; never on in production. */
  trace(message: string, fields?: LazyFields): void;
  /** Writes at `trace` with an error. */
  trace(message: string, error: unknown, fields?: LazyFields): void;
  trace(message: string, ...args: unknown[]): void {
    this.#write('trace', message, args);
  }

  /** Writes at `debug`: details for troubleshooting; off in production. */
  debug(message: string, fields?: LazyFields): void;
  /** Writes at `debug` with an error. */
  debug(message: string, error: unknown, fields?: LazyFields): void;
  debug(message: string, ...args: unknown[]): void {
    this.#write('debug', message, args);
  }

  /** Writes at `info`: important business and lifecycle events. */
  info(message: string, fields?: LazyFields): void;
  /** Writes at `info` with an error. */
  info(message: string, error: unknown, fields?: LazyFields): void;
  info(message: string, ...args: unknown[]): void {
    this.#write('info', message, args);
  }

  /** Writes at `warn`: something unexpected that was handled. */
  warn(message: string, fields?: LazyFields): void;
  /** Writes at `warn` with an error. */
  warn(message: string, error: unknown, fields?: LazyFields): void;
  warn(message: string, ...args: unknown[]): void {
    this.#write('warn', message, args);
  }

  /** Writes at `error`: a unit of work failed and needs attention. */
  error(message: string, fields?: LazyFields): void;
  /** Writes at `error` with the error that made it fail. */
  error(message: string, error: unknown, fields?: LazyFields): void;
  error(message: string, ...args: unknown[]): void {
    this.#write('error', message, args);
  }

  /** Writes at `fatal`: the process cannot go on. */
  fatal(message: string, fields?: LazyFields): void;
  /** Writes at `fatal` with the error that ends the process. */
  fatal(message: string, error: unknown, fields?: LazyFields): void;
  fatal(message: string, ...args: unknown[]): void {
    this.#write('fatal', message, args);
  }

  /**
   * Writes a duration at the level of its kind: `expected` at `debug`, `info`, `warn` and
   * `error` at their own level.
   */
  duration(message: string, durationMs: number, kind: DurationKind, fields?: LazyFields): void {
    this.#write(DURATION_LEVELS[kind], message, fields === undefined ? [] : [fields], durationMs);
  }

  #threshold(): LogLevel {
    const state = this.#state;
    const rules = currentRules(state);
    const name = this.name ?? '';
    let threshold = state.thresholds.get(name);
    if (threshold === undefined) {
      threshold = matchRule(name, rules).level;
      state.thresholds.set(name, threshold);
    }
    return threshold;
  }

  #write(level: LineLevel, message: string, args: readonly unknown[], durationMs?: number): void {
    if (!this.isEnabled(level)) {
      return;
    }
    const state = this.#state;
    // While lines are held, the providers are not set up yet: every line is kept.
    if (state.held === undefined && !state.providers.some((p) => isLevelFor(p, level))) {
      // Nobody writes this level: the fields are never computed.
      return;
    }
    emit(state, this.#build(level, message, args, durationMs));
  }

  #build(
    level: LineLevel,
    message: string,
    args: readonly unknown[],
    durationMs: number | undefined,
  ): LogRecord {
    let error: unknown = NO_ERROR;
    let fields: unknown;
    if (args.length >= 2) {
      [error, fields] = args;
    } else if (args.length === 1) {
      const [arg] = args;
      // Objects and functions are fields; an error or a thrown value of another kind is the error.
      const isFields =
        typeof arg === 'function' ||
        (typeof arg === 'object' && arg !== null && !(arg instanceof Error));
      if (isFields) {
        fields = arg;
      } else {
        error = arg;
      }
    }
    const problems: string[] = [];
    if (typeof fields === 'function') {
      try {
        fields = (fields as () => unknown)();
      } catch (e) {
        problems.push(`fields: ${e instanceof Error ? e.message : String(e)}`);
        fields = undefined;
      }
    }
    const merged =
      typeof fields === 'object' && fields !== null
        ? toLogFields({ ...this.#fields, ...(fields as LogFields) })
        : toLogFields(this.#fields);
    const name = this.name;
    const context = readContext();
    let mapped: Readonly<Record<string, unknown>> | undefined;
    if (context !== undefined) {
      const result = effectiveSchema(this.#state).mapRecord(contextReader());
      mapped = result.values;
      if (result.problem !== undefined) {
        problems.push(`mapContext: ${result.problem}`);
      }
    }
    return {
      level,
      time: new Date(),
      ...(name === undefined ? {} : { logger: name }),
      message,
      ...(merged === undefined ? {} : { fields: merged }),
      ...(error === NO_ERROR ? {} : { error: toLoggedError(error) }),
      ...(durationMs === undefined ? {} : { durationMs }),
      ...(context === undefined ? {} : { context }),
      ...(mapped === undefined ? {} : { mapped }),
      ...(this.#tags.length === 0 ? {} : { tags: this.#tags }),
      ...(problems.length === 0 ? {} : { problems }),
    };
  }
}

/** Whether a provider writes lines of the level at all (its filter is checked per line). */
function isLevelFor(provider: LogProvider, level: LineLevel): boolean {
  return provider.level === undefined || isLevelOn(level, provider.level);
}

/** The context of the active call scope, if any. */
function readContext(): LogContext | undefined {
  const scope = callScope();
  if (!scope?.isActive) {
    return undefined;
  }
  const path = scope.contextPath;
  return Object.fromEntries(
    Object.entries({
      kind: scope.kind,
      contextId: scope.contextId,
      // The path of a context without parents only repeats its id.
      contextPath: path !== undefined && path.length > 1 ? path : undefined,
      correlationId: scope.correlationId,
    }).filter(([, value]) => value !== undefined),
  );
}

/** Reads context values for `mapContext`; personal data comes back masked. */
function contextReader(): ContextReader {
  return (key) => {
    const scope = callScope();
    if (scope?.isPii?.(key) === true) {
      return scope.has(key) ? REDACTED : undefined;
    }
    return scope?.find(key);
  };
}

function logSettings(): LogConfig | undefined {
  try {
    return config.isLoaded ? config.get(LogConfig) : undefined;
  } catch {
    return undefined;
  }
}

function isLocal(): boolean {
  try {
    return config.isLoaded && config.get(CommonConfig).isLocal;
  } catch {
    return false;
  }
}

function effectiveFormat(state: LogState): LogFormat {
  return state.format ?? logSettings()?.format ?? (isLocal() ? 'text' : 'json');
}

function effectiveSchema(state: LogState): LogSchema {
  const named = logSettings()?.schema;
  const fromEnv = named === undefined ? undefined : state.schemas.get(named);
  return state.schema ?? fromEnv ?? state.schemas.get('leyyo') ?? state.base;
}

/** The level rules of every layer, the later layer winning on the same key. */
function currentRules(state: LogState): Map<string, LevelRule> {
  const settings = logSettings();
  if (state.cache.version === state.version && state.cache.settings === settings) {
    return state.cache.rules;
  }
  const rules = new Map<string, LevelRule>();
  rules.set('*', {
    key: '*',
    level: settings?.level ?? 'info',
    source: settings === undefined ? 'default' : 'env',
  });
  for (const [key, level] of Object.entries(settings?.levels ?? {})) {
    if (LEVEL_KEY.test(key)) {
      rules.set(key, { key, level, source: 'env' });
    }
  }
  for (const [layer, levels] of [
    ['code', state.codeLevels],
    ['ota', state.otaLevels],
  ] as const) {
    for (const [key, level] of levels) {
      rules.set(key, { key, level, source: layer });
    }
  }
  state.cache = { version: state.version, settings, rules };
  state.thresholds.clear();
  return rules;
}

/** The longest rule that matches a name: the name itself, a `prefix.*`, then `*`. */
function matchRule(name: string, rules: ReadonlyMap<string, LevelRule>): LevelRule {
  let best: LevelRule = rules.get('*') ?? { key: '*', level: 'info', source: 'default' };
  let bestLength = -1;
  for (const rule of rules.values()) {
    const key = rule.key;
    let length = -1;
    if (key === name) {
      length = key.length + 1;
    } else if (key.endsWith('.*')) {
      const base = key.slice(0, -2);
      if (name === base || name.startsWith(`${base}.`)) {
        length = base.length;
      }
    }
    if (length > bestLength) {
      best = rule;
      bestLength = length;
    }
  }
  return best;
}

/** Applies a patch to one layer; returns the rejected keys. */
function patchLevels(state: LogState, layer: Map<string, LogLevel>, patch: LevelPatch): string[] {
  const rejected: string[] = [];
  for (const [key, level] of Object.entries(patch)) {
    const isValid =
      LEVEL_KEY.test(key) &&
      (level === null || (LogLevelItems as readonly string[]).includes(level));
    if (!isValid) {
      rejected.push(key);
    } else if (level === null) {
      layer.delete(key);
    } else {
      layer.set(key, level);
    }
  }
  state.version += 1;
  return rejected;
}

/** A line of a record: its JSON and text forms are built once, when a provider asks. */
function toLine(record: LogRecord, schema: LogSchema): LogLine {
  let json: Readonly<Record<string, unknown>> | undefined;
  let text: string | undefined;
  return {
    record,
    json: () => (json ??= schema.toObject(record)),
    text: () => (text ??= renderText(record)),
  };
}

/** Hands a record to the providers, or keeps it back while the application starts. */
function emit(state: LogState, record: LogRecord): void {
  if (state.held !== undefined) {
    state.held.push(record);
    if (state.held.length > MAX_HELD) {
      state.held.shift();
    }
    return;
  }
  deliver(state, record);
}

function deliver(state: LogState, record: LogRecord): void {
  const format = effectiveFormat(state);
  const schema = effectiveSchema(state);
  const line = toLine(record, schema);
  let isWritten = false;
  for (const provider of state.providers) {
    if (!provider.takes(record)) {
      continue;
    }
    isWritten = true;
    try {
      if (provider.supports(format, schema.name)) {
        provider.accept(line, format);
      } else if (provider.formats.includes('text')) {
        warnOnce(state, provider, format, schema);
        provider.accept(line, 'text');
      } else {
        // The provider cannot write anything readable here: the line goes to the console.
        warnOnce(state, provider, format, schema);
        state.fallback.accept(line, 'text');
      }
    } catch {
      // A broken provider must not break the caller or the other providers.
    }
  }
  if (isWritten) {
    state.lines += 1;
  }
}

function warnOnce(
  state: LogState,
  provider: LogProvider,
  format: LogFormat,
  schema: LogSchema,
): void {
  const key = `${provider.name}/${format}/${schema.name}`;
  if (state.warned.has(key)) {
    return;
  }
  state.warned.add(key);
  const record: LogRecord = {
    level: 'warn',
    time: new Date(),
    logger: 'leyyo.core.Logger',
    message: 'log provider cannot write the format; text is written instead',
    fields: { provider: provider.name, format, schema: schema.name },
  };
  state.fallback.accept(toLine(record, schema), 'text');
}

/**
 * The logger of the process (`logger.named(OrderService)` for a class's own logger) and the
 * place its providers, schemas, format and levels are set.
 */
export class RootLogger extends Logger {
  readonly #state: LogState;

  /** Changes made over the air: they win over the environment and the code. */
  readonly ota = {
    /**
     * Applies level rules key by key: a level sets the rule, `null` removes the OTA rule (the
     * code or environment rule applies again). Invalid keys or levels are skipped and logged;
     * the change itself is logged with its actor. Returns the rejected keys.
     */
    setLevels: (patch: LevelPatch, change: OtaChange): readonly string[] => {
      const rejected = patchLevels(this.#state, this.#state.otaLevels, patch);
      this.#logChange('ota', patch, rejected, change);
      return rejected;
    },
  };

  /** @internal */
  constructor(state: LogState) {
    super(state, undefined, {}, []);
    this.#state = state;
  }

  /** The providers every line goes to. */
  get providers(): readonly LogProvider[] {
    return this.#state.providers;
  }

  /**
   * The format lines are written in: code, else `LOG_FORMAT`, else `text` on a developer
   * machine and `json` elsewhere.
   */
  get format(): LogFormat {
    return effectiveFormat(this.#state);
  }

  /** The schema JSON lines are written in: code, else `LOG_SCHEMA`, else `leyyo`. */
  get schema(): LogSchema {
    return effectiveSchema(this.#state);
  }

  /**
   * Adds a provider; the first one replaces the default console provider.
   * @throws {DeveloperError} `leyyo.core.log.not-a-provider`, `leyyo.core.log.duplicate-provider`.
   */
  defineProvider(provider: LogProvider): this {
    const state = this.#state;
    if (!(provider instanceof LogProvider)) {
      throw new DeveloperError(
        'leyyo.core.log.not-a-provider',
        'A log provider must extend LogProvider',
        {},
      );
    }
    if (!state.isDefaultProviders && state.providers.some((p) => p.name === provider.name)) {
      throw new DeveloperError(
        'leyyo.core.log.duplicate-provider',
        `Log provider "${provider.name}" is already defined`,
        { provider: provider.name },
      );
    }
    state.providers = state.isDefaultProviders ? [provider] : [...state.providers, provider];
    state.isDefaultProviders = false;
    return this;
  }

  /**
   * Adds a schema that `LOG_SCHEMA` or `setSchema` can pick by its name.
   * @throws {DeveloperError} `leyyo.core.log.not-a-schema`, `leyyo.core.log.duplicate-schema`.
   */
  defineSchema(schema: LogSchema): this {
    const schemas = this.#state.schemas;
    if (!(schema instanceof LogSchema)) {
      throw new DeveloperError(
        'leyyo.core.log.not-a-schema',
        'A log schema must extend LogSchema',
        {},
      );
    }
    if (schemas.has(schema.name)) {
      throw new DeveloperError(
        'leyyo.core.log.duplicate-schema',
        `Log schema "${schema.name}" is already defined`,
        { schema: schema.name },
      );
    }
    schemas.set(schema.name, schema);
    return this;
  }

  /**
   * Sets the format in code, once; it wins over `LOG_FORMAT`.
   * @throws {DeveloperError} `leyyo.core.log.already-set`.
   */
  setFormat(format: LogFormat): this {
    if (this.#state.format !== undefined) {
      throw alreadySet('format');
    }
    this.#state.format = format;
    return this;
  }

  /**
   * Sets the schema in code, once (a schema object is defined as well); it wins over
   * `LOG_SCHEMA`.
   * @throws {DeveloperError} `leyyo.core.log.already-set`, `leyyo.core.log.unknown-schema`.
   */
  setSchema(schema: LogSchema | string): this {
    const state = this.#state;
    if (state.schema !== undefined) {
      throw alreadySet('schema');
    }
    if (typeof schema === 'string') {
      const found = state.schemas.get(schema);
      if (found === undefined) {
        throw new DeveloperError(
          'leyyo.core.log.unknown-schema',
          `Log schema "${schema}" is not defined`,
          { schema },
        );
      }
      state.schema = found;
    } else {
      if (state.schemas.get(schema.name) !== schema) {
        this.defineSchema(schema);
      }
      state.schema = schema;
    }
    return this;
  }

  /**
   * Sets level rules in code, key by key (`*` for the general level, `prefix.*`, a name; `null`
   * removes a code rule); they win over the environment, OTA wins over them. Invalid keys or
   * levels are skipped and logged. Returns the rejected keys.
   */
  setLevels(patch: LevelPatch): readonly string[] {
    const rejected = patchLevels(this.#state, this.#state.codeLevels, patch);
    if (rejected.length > 0) {
      this.#logChange('code', patch, rejected, undefined);
    }
    return rejected;
  }

  /** Removes every rule of a layer; the layers below apply again. */
  resetLevels(layer: 'code' | 'ota'): this {
    (layer === 'code' ? this.#state.codeLevels : this.#state.otaLevels).clear();
    this.#state.version += 1;
    return this;
  }

  /** The rules in effect, one per key, with the layer each comes from. */
  levels(): readonly LevelRule[] {
    return [...currentRules(this.#state).values()];
  }

  /** The level of a logger name and the rule it comes from. */
  levelOf(name: string): LevelMatch {
    const rule = matchRule(name, currentRules(this.#state));
    return { level: rule.level, matchedBy: rule.key, source: rule.source };
  }

  /**
   * Checks that every provider can write the format and schema in effect, and that `LOG_SCHEMA`
   * names a defined schema. The lifecycle calls it once the config is loaded. On a developer
   * machine the problems are only logged (providers write text instead).
   * @throws {DeveloperError} `leyyo.core.log.unsupported` elsewhere.
   */
  verify(): void {
    const state = this.#state;
    const problems: string[] = [];
    const settings = logSettings();
    const named = settings?.schema;
    if (state.schema === undefined && named !== undefined && !state.schemas.has(named)) {
      problems.push(`LOG_SCHEMA names "${named}", which is not defined`);
    }
    const format = effectiveFormat(state);
    const schema = effectiveSchema(state);
    for (const provider of state.providers) {
      if (!provider.supports(format, schema.name)) {
        const what = format === 'json' ? `json in schema "${schema.name}"` : format;
        problems.push(`provider "${provider.name}" cannot write ${what}`);
      }
    }
    for (const key of Object.keys(settings?.levels ?? {})) {
      if (!LEVEL_KEY.test(key)) {
        problems.push(`LOG_LEVELS key "${key}" is not *, a name or a prefix ending with .*`);
      }
    }
    if (problems.length === 0) {
      return;
    }
    if (!isLocal()) {
      throw new DeveloperError('leyyo.core.log.unsupported', problems.join('; '), { problems });
    }
    const log = this.named('leyyo.core.Logger');
    for (const problem of problems) {
      log.warn('log setup problem', { problem });
    }
  }

  /** Waits until every provider has written the lines handed over so far. */
  async flush(): Promise<void> {
    await Promise.all(this.#state.providers.map((p) => p.flush().catch(() => undefined)));
  }

  /** What the logger has done so far. */
  status(): LogStatus {
    return { lines: this.#state.lines };
  }

  /**
   * Keeps lines back until `release`, so lines written while the application starts are
   * written by the providers and in the format it sets up. The lifecycle does it; at most 1000
   * lines are kept, the oldest are dropped.
   * @internal
   */
  hold(): void {
    this.#state.held ??= [];
  }

  /**
   * Writes the lines kept back by `hold`, now with the providers and format set up.
   * @internal
   */
  release(): void {
    const held = this.#state.held;
    this.#state.held = undefined;
    for (const record of held ?? []) {
      deliver(this.#state, record);
    }
  }

  /** Collects every line in the returned array instead of writing it. Only for tests. */
  $testCapture(): LogRecord[] {
    const records: LogRecord[] = [];
    this.#state.providers = [new CaptureProvider(records)];
    this.#state.isDefaultProviders = false;
    this.#state.held = undefined;
    return records;
  }

  /**
   * Back to the console provider, the default schema and format, no code or OTA levels. Only
   * for tests.
   */
  $testReset(): void {
    const state = this.#state;
    state.providers = [new ConsoleProvider()];
    state.isDefaultProviders = true;
    state.schemas.clear();
    state.schemas.set('leyyo', state.base);
    state.format = undefined;
    state.schema = undefined;
    state.codeLevels.clear();
    state.otaLevels.clear();
    state.version += 1;
    state.held = undefined;
    state.warned.clear();
    state.lines = 0;
  }

  #logChange(
    source: 'code' | 'ota',
    patch: LevelPatch,
    rejected: readonly string[],
    change: OtaChange | undefined,
  ): void {
    const log = this.named('leyyo.core.Logger');
    if (rejected.length > 0) {
      log.error('invalid log level rules skipped', {
        source,
        rejected: Object.fromEntries(rejected.map((key) => [key, String(patch[key])])),
      });
    }
    if (change !== undefined) {
      log.info('log levels changed', {
        source,
        actor: change.actor,
        reason: change.reason,
        changes: Object.fromEntries(
          Object.entries(patch).filter(([key]) => !rejected.includes(key)),
        ),
      });
    }
  }
}

/** Collects records for `$testCapture`. */
class CaptureProvider extends LogProvider<LogRecord[]> {
  readonly formats: readonly LogFormat[] = ['json', 'text'];
  readonly native: LogRecord[];

  constructor(records: LogRecord[]) {
    super('capture');
    this.native = records;
  }

  protected write(line: LogLine): void {
    this.native.push(line.record);
  }
}

function alreadySet(what: string): DeveloperError {
  return new DeveloperError('leyyo.core.log.already-set', `The log ${what} can be set only once`, {
    setting: what,
  });
}

const LOGGER_KEY = Symbol.for('leyyo.core.logger');

/** A fresh logger state: the console provider and the `leyyo` schema. */
function createState(): LogState {
  const base = new LeyyoSchema();
  return {
    providers: [new ConsoleProvider()],
    isDefaultProviders: true,
    schemas: new Map([['leyyo', base]]),
    base,
    format: undefined,
    schema: undefined,
    codeLevels: new Map(),
    otaLevels: new Map(),
    version: 0,
    cache: { version: -1, settings: undefined, rules: new Map() },
    thresholds: new Map(),
    held: undefined,
    warned: new Set(),
    fallback: new ConsoleProvider({ name: 'fallback' }),
    lines: 0,
  };
}

/** The logger of the process; a second copy of the same version of the package shares it. */
export const logger: RootLogger = ((globalThis as Record<symbol, RootLogger | undefined>)[
  LOGGER_KEY
] ??= new RootLogger(createState()));

/**
 * Adds a log provider: `defineLogProvider(new PinoProvider({ level: 'info' }, { ... }))`; the
 * first one replaces the default console provider.
 */
export function defineLogProvider(provider: LogProvider): void {
  logger.defineProvider(provider);
}

/** Adds a log schema that `LOG_SCHEMA` or `logger.setSchema` can pick by its name. */
export function defineLogSchema(schema: LogSchema): void {
  logger.defineSchema(schema);
}
