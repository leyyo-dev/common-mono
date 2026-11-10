import { asl } from '../asl/asl.ts';
import { Config } from '../config/decorators.ts';
import { config } from '../config/engine.ts';
import { systemInfo } from '../config/system.ts';
import { setErrorWatcher, type BaseError } from '../errors/base.error.ts';
import { logger } from '../log/logger.ts';
import { Field } from '../pipeline/rules.ts';
import { peekFqn } from '../registry/fqn.ts';
import { testResets } from '../registry/test-resets.ts';
import { hub } from './hub.ts';

/**
 * `ERRORS_SHOULD_FETCH_ON_START`: with a hub attached, take the errors the central application
 * watches when the pod starts (`errors.watched`), so a new pod tells of them too.
 */
@Config('leyyo.core.ErrorsConfig', { prefix: 'ERRORS' })
export class ErrorsConfig {
  @Field('boolean') shouldFetchOnStart = true;
}

/**
 * The errors the central application watches, sent down on `errors.watch-changed`: names to turn
 * on and to turn off. A name is an error's FQN (or its class name without one), a prefix ending
 * with `.*` (whole parts: `company.invoice.*`), or `*`.
 */
export interface ErrorWatch {
  /** The service it is for; every service without it. */
  readonly service?: string;
  /** Raised by the central application with every change; an older one is skipped. */
  readonly version?: number;
  /** Names to tell of from now on; empty when it only turns some off. */
  readonly on?: readonly string[];
  /** Names no longer told of; empty when it only turns some on. */
  readonly off?: readonly string[];
}

/** An error the application created, sent up on `errors.raised` while it is watched. */
export interface ErrorRaised {
  readonly service: string;
  readonly pod: string;
  /** The error's FQN, or its class name without one. */
  readonly name: string;
  readonly message: string;
  /** Its params, as they leave the service (`toPublicJSON`); its sensitive values never. */
  readonly params: Readonly<Record<string, unknown>>;
  /** The correlation id of the context it was created in. */
  readonly correlationId?: string;
  /** When it was created, ISO 8601. */
  readonly at: string;
}

/** Tells the central application of the errors it watches (`docs/hooks.md`, section 6.8). */
export interface ErrorHub {
  /** The names watched now, in order. */
  readonly watched: readonly string[];
  /** Applies a change of the watched names, as the hub does. Only for tests. */
  $testApply(watch: ErrorWatch): void;
  /** Watches nothing again. Only for tests. */
  $testReset(): void;
}

const log = logger.named('leyyo.core.ErrorHub');

/** A watched name: an FQN or a name, `prefix.*`, or `*`. */
const NAME = /^(\*|[A-Za-z0-9_$-]+(\.[A-Za-z0-9_$-]+)*(\.\*)?)$/;

class ErrorHubImpl implements ErrorHub {
  private readonly _names = new Set<string>();
  /** Whether a class is watched, decided once per class until the names change. */
  private readonly _byClass = new Map<object, boolean>();
  /** The errors told of, and those made from them, so one error goes up once. */
  private readonly _told = new WeakSet<Error>();
  private _version = -1;

  get watched(): readonly string[] {
    return [...this._names].sort();
  }

  /** Applies a change; `isWhole` replaces the names with its `on` (the state at start). */
  apply(data: unknown, isWhole: boolean): void {
    const watch = this._watchOf(data);
    if (watch === undefined) {
      log.warn('errors to watch with a wrong shape are skipped');
      return;
    }
    if (watch.service !== undefined && watch.service !== systemInfo.serviceName) {
      return;
    }
    if (watch.version !== undefined) {
      if (watch.version <= this._version) {
        return;
      }
      this._version = watch.version;
    }
    if (isWhole) {
      this._names.clear();
    }
    for (const name of watch.off ?? []) {
      this._names.delete(name);
    }
    for (const name of watch.on ?? []) {
      if (NAME.test(name)) {
        this._names.add(name);
      } else {
        log.warn('a name of an error to watch is skipped', { name });
      }
    }
    this._byClass.clear();
    // Nothing is checked while nothing is watched: an error costs one undefined check then.
    setErrorWatcher(
      this._names.size === 0
        ? undefined
        : (error) => {
            this._hear(error);
          },
    );
  }

  $testApply(watch: ErrorWatch): void {
    this.apply(watch, false);
  }

  $testReset(): void {
    this._names.clear();
    this._byClass.clear();
    this._version = -1;
    setErrorWatcher(undefined);
  }

  private _hear(error: BaseError): void {
    const cls = error.constructor;
    let isWatched = this._byClass.get(cls);
    const name = peekFqn(cls) ?? error.name;
    if (isWatched === undefined) {
      isWatched = this._isWatched(name);
      this._byClass.set(cls, isWatched);
    }
    if (!isWatched) {
      return;
    }
    // An error made from one told of already (`from`, `cast` over it) is the same error: it is
    // not told again, and what is made from it later is not either.
    this._told.add(error);
    if (error.$causes.some((c) => this._told.has(c))) {
      return;
    }
    const transport = hub.transportOf('errors');
    if (transport === undefined) {
      return;
    }
    const correlationId = asl.correlationId;
    const raised: ErrorRaised = {
      service: systemInfo.serviceName ?? 'unknown',
      pod: systemInfo.hostname,
      name,
      message: error.message,
      params: error.toPublicJSON().params,
      ...(correlationId === undefined ? {} : { correlationId }),
      at: new Date().toISOString(),
    };
    // Never in the way: the error goes on whether this is sent or not.
    transport.send('errors.raised', raised).catch((e: unknown) => {
      log.warn('a watched error could not be told', { name, cause: e });
    });
  }

  /** Whether a name is watched: the name itself, a `prefix.*` over whole parts, or `*`. */
  private _isWatched(name: string): boolean {
    for (const watched of this._names) {
      if (watched === '*' || watched === name) {
        return true;
      }
      if (watched.endsWith('.*') && name.startsWith(watched.slice(0, -1))) {
        return true;
      }
    }
    return false;
  }

  /** The watch, when it has the shape of one; `undefined` otherwise (it comes from outside). */
  private _watchOf(data: unknown): ErrorWatch | undefined {
    if (typeof data !== 'object' || data === null) {
      return undefined;
    }
    const value = data as Readonly<Record<string, unknown>>;
    const isList = (list: unknown): boolean =>
      list === undefined || (Array.isArray(list) && list.every((i) => typeof i === 'string'));
    return isList(value['on']) &&
      isList(value['off']) &&
      (value['service'] === undefined || typeof value['service'] === 'string') &&
      (value['version'] === undefined || typeof value['version'] === 'number')
      ? value
      : undefined;
  }
}

const errorHubImpl = new ErrorHubImpl();

/** Tells the central application of the errors it watches (`docs/hooks.md`, section 6.8). */
export const errorHub: ErrorHub = errorHubImpl;

// The area of the errors on the hub: the central application names the errors it wants to hear
// of (to send a message, open a ticket, ...), and the service tells of each one it creates.
hub.area({
  name: 'errors',
  channels: [
    {
      channel: 'errors.watch-changed',
      mode: 'broadcast',
      apply: (data) => {
        errorHubImpl.apply(data, false);
      },
    },
  ],
  resync: {
    channel: 'errors.watched',
    isOn: () => config.get(ErrorsConfig).shouldFetchOnStart,
    request: () => ({
      ...(systemInfo.serviceName === undefined ? {} : { service: systemInfo.serviceName }),
    }),
    apply: (answer) => {
      errorHubImpl.apply(answer, true);
    },
  },
});

// Back to the start in a test: testResets.$testRun().
testResets.register('leyyo.core.error-hub', () => {
  errorHub.$testReset();
});
