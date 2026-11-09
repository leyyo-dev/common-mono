/**
 * Security middleware: the mechanism only. What a token is, how it is verified and where
 * permissions come from are plugged in centrally as callbacks
 * (`registry.get(Authenticate).setCallback(...)`), e.g. by a JWT or IAM package. All of them are
 * checks that run before the input pipeline, in a fixed order (`after`): authentication, then
 * the claim checks and group rules, then loading permissions, then the permission and role rules
 * (a rule waits only for what it reads).
 */

import { DeveloperError } from '../errors/base.error.ts';
import { ForbiddenError, UnauthorizedError } from '../errors/http.errors.ts';
import { token } from '../di/token.ts';
import { builtin } from '../registry/builtins.ts';
import { registry } from '../registry/registry.ts';
import type { HandlerContext } from '../handler/context.ts';
import { defineCheck, type CheckFailure } from '../handler/middleware.ts';

/** Claims of the caller (e.g. of a verified JWT), written by `@Authenticate`'s callback. */
export const AUTH_CLAIMS = token<Readonly<Record<string, unknown>>>('leyyo.core.AuthClaims');
/** Permissions of the caller, granted by IAM; written by `@LoadPermissions`'s callback. */
export const PERMISSIONS = token<readonly string[]>('leyyo.core.Permissions');
/** Roles of the caller, granted by IAM; written by `@LoadPermissions`'s callback. */
export const ROLES = token<readonly string[]>('leyyo.core.Roles');
/**
 * User groups of the caller: what the user is part of (a team, a department), not what IAM
 * grants. Written with the user's identity, by `@Authenticate`'s callback (e.g. from a claim).
 */
export const GROUPS = token<readonly string[]>('leyyo.core.Groups');

/**
 * Contexts with a caller: incoming work that can carry credentials.
 * @internal
 */
export const SECURED_CONTEXTS = ['http', 'graphql', 'ws', 'event'];

const UNAUTHENTICATED: CheckFailure = UnauthorizedError;
/** @internal */
export const FORBIDDEN: CheckFailure = ForbiddenError;

/** Refuses an empty value list: `@HasPermission()` means nothing. */
function nonEmpty(name: string) {
  return (values: readonly string[]): void => {
    if (values.length === 0) {
      throw new DeveloperError('leyyo.core.auth.no-values', `@${name} needs at least one value`, {
        decorator: name,
        hint: 'The decorator checks the caller against the values it lists; with none it would refuse or allow everyone.',
        fix: `List the accepted values, at least one: @${name}('first') or @${name}('first', 'second').`,
      });
    }
  };
}

function claimValues(ctx: HandlerContext, claim: string): readonly string[] {
  const value = ctx.find(AUTH_CLAIMS)?.[claim];
  if (typeof value === 'string') {
    return claim === 'scope' ? value.split(' ').filter((v) => v !== '') : [value];
  }
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

const anyOf = (have: readonly string[], wanted: readonly string[]): boolean =>
  wanted.some((w) => have.includes(w));

const authenticateDef = builtin('leyyo.core.Authenticate', () =>
  defineCheck({
    fqn: 'leyyo.core.Authenticate',
    contexts: SECURED_CONTEXTS,
    tags: ['security'],
    failure: UNAUTHENTICATED,
  }),
);
/**
 * Reads and verifies the caller's credentials (e.g. a JWT) and writes its claims to
 * `AUTH_CLAIMS`; `false` answers 401. Its callback must be set by the application.
 */
export const Authenticate = authenticateDef.factory(() => authenticateDef.decorate());

const apiKeyDef = builtin('leyyo.core.ApiKey', () =>
  defineCheck({
    fqn: 'leyyo.core.ApiKey',
    contexts: SECURED_CONTEXTS,
    tags: ['security'],
    failure: UNAUTHENTICATED,
  }),
);
/** Verifies an API key; `false` answers 401. Its callback must be set by the application. */
export const ApiKey = apiKeyDef.factory(() => apiKeyDef.decorate());

const checkIssuerDef = builtin('leyyo.core.CheckIssuer', () =>
  defineCheck<readonly string[]>({
    fqn: 'leyyo.core.CheckIssuer',
    contexts: SECURED_CONTEXTS,
    tags: ['security'],
    after: [Authenticate],
    failure: UNAUTHENTICATED,
    validate: nonEmpty('CheckIssuer'),
    defaultCallback: (ctx: HandlerContext, issuers: readonly string[]) =>
      anyOf(claimValues(ctx, 'iss'), issuers),
  }),
);
/** The `iss` claim must be one of the issuers; 401 otherwise. */
export const CheckIssuer = checkIssuerDef.factory((...issuers: string[]) =>
  checkIssuerDef.decorate(issuers),
);

const checkAudienceDef = builtin('leyyo.core.CheckAudience', () =>
  defineCheck<readonly string[]>({
    fqn: 'leyyo.core.CheckAudience',
    contexts: SECURED_CONTEXTS,
    tags: ['security'],
    after: [Authenticate],
    failure: UNAUTHENTICATED,
    validate: nonEmpty('CheckAudience'),
    defaultCallback: (ctx: HandlerContext, audiences: readonly string[]) =>
      anyOf(claimValues(ctx, 'aud'), audiences),
  }),
);
/** The `aud` claim (a string or a list) must contain one of the audiences; 401 otherwise. */
export const CheckAudience = checkAudienceDef.factory((...audiences: string[]) =>
  checkAudienceDef.decorate(audiences),
);

const requireScopeDef = builtin('leyyo.core.RequireScope', () =>
  defineCheck<readonly string[]>({
    fqn: 'leyyo.core.RequireScope',
    contexts: SECURED_CONTEXTS,
    tags: ['security'],
    repeat: 'multiple',
    after: [Authenticate],
    failure: FORBIDDEN,
    validate: nonEmpty('RequireScope'),
    defaultCallback: (ctx: HandlerContext, scopes: readonly string[]) =>
      anyOf([...claimValues(ctx, 'scope'), ...claimValues(ctx, 'scp')], scopes),
  }),
);
/**
 * One of the OAuth2 scopes (`scope` claim, space separated, or `scp` list) must be granted;
 * stacked decorators must all pass. 403 otherwise.
 */
export const RequireScope = requireScopeDef.factory((...scopes: string[]) =>
  requireScopeDef.decorate(scopes),
);

const loadPermissionsDef = builtin('leyyo.core.LoadPermissions', () =>
  defineCheck({
    fqn: 'leyyo.core.LoadPermissions',
    contexts: SECURED_CONTEXTS,
    tags: ['security'],
    after: [Authenticate],
    failure: FORBIDDEN,
  }),
);
/**
 * Loads what IAM grants the caller into `PERMISSIONS` and `ROLES`;
 * `false` answers 403, a thrown error (IAM down) passes as it is. Its callback must be set by the
 * application and should cache.
 */
export const LoadPermissions = loadPermissionsDef.factory(() => loadPermissionsDef.decorate());

function listRule(
  name: string,
  list: typeof PERMISSIONS,
  isDeny: boolean,
  after: typeof Authenticate,
) {
  const def = builtin(`leyyo.core.${name}`, () =>
    defineCheck<readonly string[]>({
      fqn: `leyyo.core.${name}`,
      contexts: SECURED_CONTEXTS,
      tags: ['security'],
      repeat: 'multiple',
      after: [after],
      failure: FORBIDDEN,
      validate: nonEmpty(name),
      defaultCallback: (ctx: HandlerContext, values: readonly string[]) => {
        const matches = anyOf(ctx.find(list) ?? [], values);
        return isDeny ? !matches : matches;
      },
    }),
  );
  return def.factory((...values: string[]) => def.decorate(values));
}

/**
 * One of the permissions is needed (or); stacked decorators must all pass (and). 403 otherwise.
 * Scopes add up: class and method rules both apply.
 */
export const HasPermission = listRule('HasPermission', PERMISSIONS, false, LoadPermissions);
/** None of the permissions may be held; a deny always wins. 403 otherwise. */
export const DenyPermission = listRule('DenyPermission', PERMISSIONS, true, LoadPermissions);
/**
 * One of the IAM roles is needed (or); stacked decorators must all pass (and). 403 otherwise.
 * Prefer `@HasPermission`: a role is only a bundle of permissions.
 */
export const HasRole = listRule('HasRole', ROLES, false, LoadPermissions);
/** None of the IAM roles may be held; a deny always wins. 403 otherwise. */
export const DenyRole = listRule('DenyRole', ROLES, true, LoadPermissions);
/**
 * One of the user groups is needed (or); stacked decorators must all pass (and). 403 otherwise.
 * Needs only authentication: groups come with the user, not from IAM.
 */
export const HasGroup = listRule('HasGroup', GROUPS, false, Authenticate);
/** None of the user groups may be held; a deny always wins. 403 otherwise. */
export const DenyGroup = listRule('DenyGroup', GROUPS, true, Authenticate);

const publicDef = builtin('leyyo.core.Public', () =>
  registry.define({
    fqn: 'leyyo.core.Public',
    targets: ['class', 'method'],
    tags: ['security'],
  }),
);
/**
 * Opens an endpoint: on a method it drops the security middleware of the app and the class, on
 * a class that of the app. Security decorators written below it still apply.
 */
export const Public = publicDef.factory(() => publicDef.decorate());
