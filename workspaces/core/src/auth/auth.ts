/**
 * The caller as the call's context holds it, and the questions other packages ask about it. This
 * is the only part of security that lives in the core: what a security package writes into the
 * call (the scheme, the claims, the token, the permissions, roles and groups) and two hooks that
 * answer for it (`permissionCheck`, `fieldGuard`). A package that needs to know about the caller
 * reads these and never depends on how they were loaded.
 */

import { DeveloperError } from '../errors/base.error.ts';
import { token } from '../di/token.ts';
import { callScope } from '../handler/scope.ts';
import type { AnyClass } from '../registry/registry.ts';
import type { InputWrite } from './input-write.ts';

/** The authentication scheme the caller used (`jwt`, `api-key`...), written by the security package. */
export const AUTH_SCHEME = token<string>('leyyo.core.AuthScheme');
/** Claims of the caller (e.g. of a verified JWT), written by `@Authenticate`'s callback. */
export const AUTH_CLAIMS = token<Readonly<Record<string, unknown>>>('leyyo.core.AuthClaims');
/**
 * The credential the caller sent (e.g. the raw JWT), for passing it on to another service; a
 * secret, never logged.
 */
export const AUTH_TOKEN = token<string>('leyyo.core.AuthToken', { snapshot: 'mask' });
/** Permissions of the caller, granted by IAM; written by `@LoadPermissions`'s callback. */
export const PERMISSIONS = token<readonly string[]>('leyyo.core.Permissions');
/** Roles of the caller, granted by IAM; written by `@LoadPermissions`'s callback. */
export const ROLES = token<readonly string[]>('leyyo.core.Roles');
/**
 * User groups of the caller: what the user is part of (a team, a department), not what IAM
 * grants. Written by the security package, with the user's identity or the permissions.
 */
export const GROUPS = token<readonly string[]>('leyyo.core.Groups');

/** The caller as field rules see it; read from the active call when not given. */
export interface AccessCaller {
  readonly permissions?: readonly string[] | undefined;
  readonly roles?: readonly string[] | undefined;
  readonly groups?: readonly string[] | undefined;
}

/** The caller of the active call: its permissions, roles and groups; empty outside a call. */
function callerOfScope(): AccessCaller {
  const scope = callScope();
  if (scope?.isActive !== true) {
    return {};
  }
  return {
    permissions: scope.find(PERMISSIONS),
    roles: scope.find(ROLES),
    groups: scope.find(GROUPS),
  };
}

/** Options of `permissionCheck.has`. */
export interface PermissionQuery {
  /**
   * The answer when no hook is set or the hook does not decide (`undefined`): `true` by default,
   * so an application without security is not restricted. Give `false` where the permission
   * opens a protection (changing an immutable field).
   */
  readonly fallback?: boolean;
}

/**
 * Decides whether the caller of the active call may do `action` on `resource` (an FQN, or
 * `undefined` for an action of the service): only `true` allows it; `undefined` leaves it to the
 * fallback.
 */
export type PermissionHook = (action: string, resource: string | undefined) => boolean | undefined;

/**
 * Asks whether the caller may do something, for packages that need a permission (an entity
 * package opening an immutable field). How permissions are named and compared belongs to the
 * hook, set by a security package; without one every question gets its fallback, silently.
 */
export interface PermissionCheck {
  /** Whether a hook is set. */
  readonly hasHook: boolean;
  /**
   * Whether the caller of the active call may do `action` on `resource`: the hook's answer, or
   * the fallback (`true` by default) when there is no hook or it does not decide.
   */
  has(action: string, resource?: string, query?: PermissionQuery): boolean;
  /**
   * Sets the hook, once at startup.
   * @throws {DeveloperError} `leyyo.core.permission-check.hook-set` when one is already set.
   */
  use(hook: PermissionHook): void;
  /** Removes the hook. Only for tests. */
  $testReset(): void;
}

class PermissionCheckImpl implements PermissionCheck {
  private _hook: PermissionHook | undefined;

  get hasHook(): boolean {
    return this._hook !== undefined;
  }

  has(action: string, resource?: string, query: PermissionQuery = {}): boolean {
    const answer: unknown = this._hook?.(action, resource) ?? query.fallback ?? true;
    // A hook that answers a truthy value of another type (a record, a promise) allows nothing.
    return answer === true;
  }

  use(hook: PermissionHook): void {
    if (this._hook !== undefined) {
      throw new DeveloperError(
        'leyyo.core.permission-check.hook-set',
        'permissionCheck already has a hook',
        {
          hint: 'One security package answers the permission questions of the process; two would contradict each other.',
          fix: 'Keep one permissionCheck.use(...): remove the second call, or attach only one security provider.',
        },
      );
    }
    this._hook = hook;
  }

  $testReset(): void {
    this._hook = undefined;
  }
}

/** The permission questions of the process. */
export const permissionCheck: PermissionCheck = new PermissionCheckImpl();

/**
 * The answer of `viewerOf` for a class no rule hides a field of: every field is seen. A hook gives
 * this very function back for such a class, so the output pipeline uses the steps it keeps for the
 * class and asks nothing per field (common-1892).
 */
export const everyFieldVisible = (): true => true;

/** Answers which fields of a class a caller may see; set by a security package. */
export interface FieldGuardHook {
  /**
   * Whether the caller may see each field of the class, the rules read once; the output pipeline
   * uses it for every DTO instance it copies. A class whose fields are all seen by every caller is
   * answered with `everyFieldVisible`.
   */
  viewerOf(cls: AnyClass, caller: AccessCaller): (field: string) => boolean;
  /**
   * Whether the field may be left out for some callers, e.g. so a GraphQL schema makes it
   * nullable.
   */
  mayHide(cls: AnyClass, field: string): boolean;
  /**
   * Throws when the caller may not make the change: each field of `input` that differs from
   * `previous` (`undefined` for a new record) is set, updated or cleared. A hook that only hides
   * fields leaves it out, and every write is allowed.
   */
  authorize?(
    cls: AnyClass,
    previous: object | undefined,
    input: object,
    caller: AccessCaller,
  ): void;
  /**
   * Throws when the caller may not write the fields of a handler's input, judged by `write`
   * alone, without the record: on `create` every field given a value is set; on `change` a field
   * given a value is updated and one given `null` is cleared. A store that writes the record
   * later checks the precise change again with `authorize`.
   */
  authorizeInput?(cls: AnyClass, input: object, write: InputWrite, caller: AccessCaller): void;
}

/**
 * The kinds of a call that a caller makes from outside the service; their writes follow the field
 * rules even without credentials (a public route cannot write a protected field). MQTT messages
 * come from devices and other callers outside, so `mqtt` is one of them.
 *
 * The kind is that of the context the write runs in: work started in a context of another kind
 * from inside a caller's call (`callRunner.run('cron', ...)` or `asl.run('event', ...)` in an
 * HTTP handler) starts a new context and writes as the system. Start such work only for what the
 * system does on its own; what the caller asked for stays in the caller's context (or a fork).
 */
const CALLER_KINDS: readonly string[] = ['http', 'graphql', 'ws', 'grpc', 'mqtt'];

/**
 * Which fields of a response the caller may see, and which fields a caller may write. The core's
 * output pipeline asks it, stores ask it before they write; without a hook every field is sent and
 * written, and none may be hidden.
 */
export interface FieldGuard {
  /** Whether a hook is set. */
  readonly hasHook: boolean;
  /** Whether the caller (the active call's when not given) may see each field of the class. */
  viewerOf(cls: AnyClass, caller?: AccessCaller): (field: string) => boolean;
  /** Whether the field may be left out for some callers. */
  mayHide(cls: AnyClass, field: string): boolean;
  /**
   * Checks a write of a record of `cls` against the field rules, for the caller of the active
   * call: `previous` is the record as it is (`undefined` when it is created), `input` the fields
   * written. Only a caller's call is checked: one from outside the service (HTTP, GraphQL,
   * WebSocket, gRPC, MQTT) or one that authenticated (an event with a token); jobs, tasks, the
   * startup and events of other services without a token write as the system, and so does work
   * started in a context of another kind from inside a caller's call (`callRunner.run('cron',
   * ...)` in an HTTP handler).
   * @throws {BaseError} The hook's error (`FieldAccessDeniedError` of `@leyyo/security`, 403) when a
   * field may not be written.
   */
  authorizeWrite(cls: AnyClass, previous: object | undefined, input: object): void;
  /**
   * Checks the input of a handler against the field rules of its class, for the caller of the
   * active call, by what the transport says the input writes (`inputWrite`): a hand-written
   * handler cannot let a caller set a field its rules protect. The same calls are checked as by
   * `authorizeWrite`; a field without a rule stays open.
   * @throws {BaseError} The hook's error (`FieldAccessDeniedError` of `@leyyo/security`, 403) when a
   * field may not be written.
   */
  authorizeInput(cls: AnyClass, input: object, write: InputWrite): void;
  /**
   * Sets the hook, once at startup.
   * @throws {DeveloperError} `leyyo.core.field-guard.hook-set` when a package already set one.
   */
  use(hook: FieldGuardHook): void;
  /** Removes the hook. Only for tests. */
  $testReset(): void;
}

class FieldGuardImpl implements FieldGuard {
  private _hook: FieldGuardHook | undefined;

  get hasHook(): boolean {
    return this._hook !== undefined;
  }

  viewerOf(cls: AnyClass, caller?: AccessCaller): (field: string) => boolean {
    const hook = this._hook;
    return hook === undefined ? everyFieldVisible : hook.viewerOf(cls, caller ?? callerOfScope());
  }

  mayHide(cls: AnyClass, field: string): boolean {
    return this._hook?.mayHide(cls, field) ?? false;
  }

  authorizeWrite(cls: AnyClass, previous: object | undefined, input: object): void {
    const hook = this._hook;
    if (hook?.authorize !== undefined && this._isCallerCall()) {
      hook.authorize(cls, previous, input, callerOfScope());
    }
  }

  authorizeInput(cls: AnyClass, input: object, write: InputWrite): void {
    const hook = this._hook;
    if (hook?.authorizeInput !== undefined && this._isCallerCall()) {
      hook.authorizeInput(cls, input, write, callerOfScope());
    }
  }

  /** Whether the active call is a caller's: from outside the service, or authenticated. */
  private _isCallerCall(): boolean {
    const scope = callScope();
    return (
      scope?.isActive === true &&
      (CALLER_KINDS.includes(scope.kind ?? '') || scope.find(AUTH_SCHEME) !== undefined)
    );
  }

  use(hook: FieldGuardHook): void {
    if (this._hook !== undefined) {
      throw new DeveloperError('leyyo.core.field-guard.hook-set', 'fieldGuard already has a hook', {
        hint: 'One security package decides which fields a caller sees; two would contradict each other.',
        fix: 'Keep one fieldGuard.use(...): remove the second call, or attach only one security provider.',
      });
    }
    this._hook = hook;
  }

  $testReset(): void {
    this._hook = undefined;
  }
}

/** The field visibility of the process. */
export const fieldGuard: FieldGuard = new FieldGuardImpl();

/**
 * Whether the application has something a security layer would guard: a compiled handler that is
 * not open to every caller, i.e. neither it nor its class carries a decorator tagged
 * `opens-security` (`@Public` of a security package), and none of its middleware is tagged
 * `secures-itself` (it checks the caller without a security layer, e.g. `@VerifyWebhook` of
 * `@leyyo/webhook-receiver` by the signature of the body). The lifecycle's warning about a missing
 * security layer (`leyyo.core.security.none`) waits for the first such handler, so an
 * application whose handlers are all `@Public` (the one `leyyo new` makes) starts without it
 * (common-1290).
 * @internal
 */
export interface SecurityNeeds {
  /** The first closed handler compiled (`OrderController.get`); `undefined` while there is none. */
  readonly firstClosed: string | undefined;
  /**
   * Notes a compiled handler; the handler compiler calls it.
   * @param handler `Class.member`.
   * @param isOpen Whether it or its class is open (`opens-security`), or its middleware secures it
   * by itself (`secures-itself`).
   */
  note(handler: string, isOpen: boolean): void;
  /**
   * Calls `callback` once with the first closed handler: at once when one was compiled, else when
   * the first one is (a handler compiled while running). A later call replaces a waiting callback.
   */
  whenClosed(callback: (handler: string) => void): void;
  /** Forgets the handlers and the waiting callback. Only for tests. */
  $testReset(): void;
}

class SecurityNeedsImpl implements SecurityNeeds {
  private _firstClosed: string | undefined;
  private _waiting: ((handler: string) => void) | undefined;

  get firstClosed(): string | undefined {
    return this._firstClosed;
  }

  note(handler: string, isOpen: boolean): void {
    if (isOpen || this._firstClosed !== undefined) {
      return;
    }
    this._firstClosed = handler;
    const waiting = this._waiting;
    this._waiting = undefined;
    waiting?.(handler);
  }

  whenClosed(callback: (handler: string) => void): void {
    if (this._firstClosed === undefined) {
      this._waiting = callback;
      return;
    }
    callback(this._firstClosed);
  }

  $testReset(): void {
    this._firstClosed = undefined;
    this._waiting = undefined;
  }
}

/**
 * The handlers a security layer would guard, noted by the handler compiler.
 * @internal
 */
export const securityNeeds: SecurityNeeds = new SecurityNeedsImpl();
