import { createHmac } from 'node:crypto';
import { configOptionsOf, fieldMarks, type ConfigClass } from '../config/decorators.ts';
import { config, type ConfigKeyReport } from '../config/engine.ts';
import { systemInfo } from '../config/system.ts';
import type { SourceSettings } from '../config/source-settings.ts';
import { fieldsOf } from '../pipeline/rules.ts';
import { findByFqn, getFqn } from '../registry/fqn.ts';
import { testResets } from '../registry/test-resets.ts';
import type { AnyClass } from '../registry/registry.ts';
import { HookSet, type HookEmitScope } from './hook-set.ts';
import type { DigestKey, HookAddOptions, HookTransport } from './hook-transport.ts';
import { useEverySource, type MessagingHook } from './messaging-hook.ts';
import { isPlainObject } from '../constants.ts';
import { isPiiKeyName, isSecretText } from '../log/value.ts';

/**
 * A secret as it leaves the process: the HMAC-SHA256 of it with the hook's key. One-way, so
 * nobody gets the secret back, and without the key not even a weak one can be guessed; equal
 * secrets give equal digests.
 */
export interface SecretDigest {
  /** Always `hmac-sha256`. */
  readonly algorithm: 'hmac-sha256';
  /** The id of the key it was made with. */
  readonly keyId: string;
  /** The digest, in hex. */
  readonly value: string;
}

/** The config a connection was read from. */
export interface SourceConfigInfo {
  /** The FQN of the section (a named instance's fork: `...SqlPostgresReportsConfig`). */
  readonly fqn: string;
  /** Its key prefix, `SQL_POSTGRES`. */
  readonly prefix: string | undefined;
  /** Where each key came from (`env`, an alias, the fallback, the default); never values. */
  readonly keys: readonly ConfigKeyReport[];
}

/** A connection of a data source opened (`docs/hooks.md`). */
export interface SourceOpened {
  /** The application, its package name without the scope (`orders-service`); `unknown` without one. */
  readonly service: string;
  /** The process's host name: the pod in Kubernetes. */
  readonly pod: string;
  /** The area, `sql`. */
  readonly area: string;
  /** The driver's technology, `postgres`. */
  readonly tech: string;
  /** The name of the connection, `main`. */
  readonly name: string;
  /** The driver class's FQN, else its name. */
  readonly driver: string;
  /** How `.configure(...)` was given. */
  readonly given: 'options' | 'config';
  /** The config it was read from, when `given` is `config`. */
  readonly config?: SourceConfigInfo;
  /** The resolved options; secrets as `SecretDigest`s. */
  readonly fields: Readonly<Record<string, unknown>>;
  /** Fields left out: objects only code gives, and secrets when the hook has no key. */
  readonly omitted: readonly string[];
  /** Whether `.native(...)` was given; its values are never sent. */
  readonly hasNative: boolean;
  /** The connection of another driver it uses, when it shares one (`dsr.5.5`). */
  readonly sharedWith?: { readonly area: string; readonly name: string };
  /**
   * When it opened, ISO 8601, UTC.
   * @see ISO 8601
   */
  readonly openedAt: string;
}

/** A connection of a data source closed. */
export interface SourceClosed {
  /** As in `SourceOpened`. */
  readonly service: string;
  /** As in `SourceOpened`. */
  readonly pod: string;
  readonly area: string;
  readonly tech: string;
  readonly name: string;
  /**
   * When it closed, ISO 8601, UTC.
   * @see ISO 8601
   */
  readonly closedAt: string;
  /** How long it was open. */
  readonly openMs: number;
}

/** The hook of a data-source area; each area names it (`SqlHook = SourceHook`). */
export interface SourceHook {
  /** A connection opened. */
  opened?(event: SourceOpened): void | Promise<void>;
  /** A connection closed. */
  closed?(event: SourceClosed): void | Promise<void>;
}

/** What a data-source base gives when a connection opened. */
export interface SourceOpenInput {
  readonly area: string;
  readonly tech: string;
  readonly name: string;
  /** The connection itself, for its class. */
  readonly driver: object;
  readonly settings: SourceSettings<object, object>;
  /** The resolved options. */
  readonly options: object;
  /** What `.native(...)` gave; `undefined` without it. */
  readonly library: unknown;
  readonly sharedWith?: { readonly area: string; readonly name: string };
  /** The connection's own hooks (`.hook(...)` of its setup), when it has any. */
  readonly own?: HookSet<SourceHook> | undefined;
}

/** What a data-source base gives when a connection closed. */
export interface SourceCloseInput {
  readonly area: string;
  readonly tech: string;
  readonly name: string;
  /** When it opened, epoch milliseconds. */
  readonly openedAt: number;
  /** The connection's own hooks, as in `SourceOpenInput`. */
  readonly own?: HookSet<SourceHook> | undefined;
}

/**
 * The hooks of every data source of the process, whatever its area (sql, cache, broker, ...),
 * also the connections a library opens for itself: one call instead of one per area.
 */
export interface SourceHooks {
  /**
   * Attaches a hook for every connection that has no hooks of its own; with `override` for those
   * too, replacing their own. A transport takes each event on its area's channel (`sql.opened`).
   * Only the application attaches (`attachGuard`).
   * @throws {DeveloperError} `leyyo.core.pool.attach-in-construction`,
   * `leyyo.core.pool.attach-from-package`.
   */
  hook(value: MessagingHook | HookTransport, options?: HookAddOptions): void;
  /** Only for tests: forgets every hook. */
  $testReset(): void;
}

/** The set behind `sourceHooks`. */
const everySource = new HookSet<MessagingHook>('source', '@leyyo/core');
// The endpoints of the messaging areas go to the same hooks of every source.
useEverySource(everySource);

class SourceHooksImpl implements SourceHooks {
  hook(value: MessagingHook | HookTransport, options?: HookAddOptions): void {
    everySource.add(value, options);
  }

  $testReset(): void {
    everySource.$testReset();
  }
}

/** The hooks of every data source of the process (`docs/hooks.md`, section 1.1). */
export const sourceHooks: SourceHooks = new SourceHooksImpl();

testResets.register('leyyo.core.source-hooks', () => {
  sourceHooks.$testReset();
});

/** Builds and sends the events of the data-source hooks; the bases call it. */
export interface SourceHookTool {
  /**
   * Sends `opened` to the hooks of every data source and of the area's set, or to the connection's
   * own hooks when it has any (unless a default overrides them); nothing when none would take it.
   */
  opened(hooks: HookSet<SourceHook>, input: SourceOpenInput): void;
  /** Sends `closed` to the same hooks as `opened`. */
  closed(hooks: HookSet<SourceHook>, input: SourceCloseInput): void;
  /** The digest of a secret with a key. */
  digest(secret: string, key: DigestKey): SecretDigest;
}

const isScalar = (value: unknown): boolean =>
  value === null || ['string', 'number', 'boolean'].includes(typeof value);

class SourceHookToolImpl implements SourceHookTool {
  opened(hooks: HookSet<SourceHook>, input: SourceOpenInput): void {
    const scope = this._scopeOf(input.own);
    if (hooks.$leyyo.isIdle(scope)) {
      return;
    }
    const openedAt = new Date().toISOString();
    hooks.$leyyo.emit('opened', (key) => this._openedOf(input, key, openedAt), scope);
  }

  closed(hooks: HookSet<SourceHook>, input: SourceCloseInput): void {
    const scope = this._scopeOf(input.own);
    if (hooks.$leyyo.isIdle(scope)) {
      return;
    }
    const now = Date.now();
    hooks.$leyyo.emit(
      'closed',
      (): SourceClosed => ({
        ...this._origin(),
        area: input.area,
        tech: input.tech,
        name: input.name,
        closedAt: new Date(now).toISOString(),
        openMs: now - input.openedAt,
      }),
      scope,
    );
  }

  digest(secret: string, key: DigestKey): SecretDigest {
    return {
      algorithm: 'hmac-sha256',
      keyId: key.id,
      value: createHmac('sha256', key.secret).update(secret).digest('hex'),
    };
  }

  private _openedOf(
    input: SourceOpenInput,
    key: DigestKey | undefined,
    openedAt: string,
  ): SourceOpened {
    const { settings } = input;
    const own: ConfigClass<object> | undefined =
      'options' in settings ? settings.own : settings.section;
    const omitted: string[] = [];
    const fields = this._fieldsOf(input.options, own, key, '', omitted);
    const cls = input.driver.constructor as AnyClass;
    return {
      ...this._origin(),
      area: input.area,
      tech: input.tech,
      name: input.name,
      driver: getFqn(cls) ?? cls.name,
      given: 'options' in settings ? 'options' : 'config',
      ...('options' in settings ? {} : { config: this._configOf(settings.section) }),
      fields,
      omitted,
      hasNative: input.library !== undefined,
      ...(input.sharedWith === undefined ? {} : { sharedWith: input.sharedWith }),
      openedAt,
    };
  }

  /** The defaults of every data source above the area's set, and the connection's own hooks. */
  private _scopeOf(own: HookSet<SourceHook> | undefined): HookEmitScope<SourceHook> {
    return { own, defaults: [everySource] };
  }

  /** The service and the pod an event comes from. */
  private _origin(): { service: string; pod: string } {
    return { service: systemInfo.serviceName ?? 'unknown', pod: systemInfo.instance };
  }

  private _configOf(section: ConfigClass<object>): SourceConfigInfo {
    const fqn = getFqn(section) ?? section.name;
    return {
      fqn,
      prefix: configOptionsOf(section)?.prefix,
      keys: config.isLoaded ? config.report().filter((r) => r.section === fqn) : [],
    };
  }

  /** The fields of options: plain values as they are, secrets digested, objects left out. */
  private _fieldsOf(
    options: object,
    cls: AnyClass | undefined,
    key: DigestKey | undefined,
    path: string,
    omitted: string[],
  ): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(options)) {
      const at = path === '' ? name : `${path}.${name}`;
      if (value === undefined) {
        continue;
      }
      // Marked `@Secret` on its config class; without a class (a driver that takes options only,
      // a nested object of the library) a key that names a secret (`password`, `apiKey`,
      // `token`, ...) is one too.
      const isSecret =
        (cls !== undefined ? fieldMarks(cls, name).isSecret : isPiiKeyName(name)) ||
        (typeof value === 'string' && isSecretText(value));
      if (isSecret) {
        if (key !== undefined && (typeof value === 'string' || typeof value === 'number')) {
          out[name] = this.digest(String(value), key);
        } else {
          omitted.push(at);
        }
      } else if (isScalar(value)) {
        out[name] = value;
      } else if (Array.isArray(value)) {
        if (value.every(isScalar)) {
          out[name] = [...(value as unknown[])];
        } else {
          omitted.push(at);
        }
      } else if (isPlainObject(value)) {
        const nested = this._nestedOf(cls, name);
        if (nested === undefined && cls !== undefined) {
          // An object no config class describes (`basicAuth`, `headers`, `credential` of a
          // library): nothing says which of its values are secret, so it is left out.
          omitted.push(at);
        } else {
          out[name] = this._fieldsOf(value, nested, key, at, omitted);
        }
      } else {
        omitted.push(at);
      }
    }
    return out;
  }

  /** The config class of a nested field (`pool` of a server config), when it has one. */
  private _nestedOf(cls: AnyClass | undefined, name: string): AnyClass | undefined {
    if (cls === undefined) {
      return undefined;
    }
    const node = fieldsOf(cls).find((f) => f.name === name)?.node;
    if (node?.kind !== 'ref') {
      return undefined;
    }
    const target = findByFqn(node.name);
    return typeof target === 'function' ? (target as AnyClass) : undefined;
  }
}

/** Builds and sends the events of the data-source hooks (`docs/hooks.md`). */
export const sourceHookTool: SourceHookTool = new SourceHookToolImpl();
