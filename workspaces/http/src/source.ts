import {
  builtin,
  DeveloperError,
  fieldsOf,
  registry,
  type AnyClass,
  type DecoratorSpec,
} from '@leyyo/core';
import type { HttpMethod, HttpRoute } from './route.ts';

/** Where a field of an input DTO is read from (server) or written to (client). */
export type HttpSource = 'path' | 'query' | 'header' | 'cookie' | 'body' | 'upload';

/** Options of `@Upload`. */
export interface UploadOptions {
  /** The largest file the field takes; larger ones are answered with 413. */
  readonly maxSizeBytes?: number;
  /** Media types the field takes, e.g. `['image/png', 'image/jpeg']`; others are answered with 422. */
  readonly types?: readonly string[];
  /**
   * The most files the field takes, as Multer's `maxCount`; more are answered with 413. Unset: up to
   * the form's limit of files.
   */
  readonly maxCount?: number;
}

/** Options of a source decorator as stored. */
interface SourceOptions extends UploadOptions {
  readonly source: HttpSource;
  /** The header's name for `@Header`, the cookie's for `@Cookie`. */
  readonly name?: string;
}

/** The source of one field of an input DTO. */
export interface FieldSource extends UploadOptions {
  readonly field: string;
  readonly source: HttpSource;
  /**
   * The header (lower case) for `header`, the cookie as given for `cookie` (cookie names are
   * case-sensitive); the field itself for the others.
   */
  readonly key: string;
  /** Whether a decorator gave it; otherwise it follows the method (and the path parameters). */
  readonly isExplicit: boolean;
}

const HEADER = /^[A-Za-z0-9-]+$/;
/**
 * A cookie name: an RFC 6265 token.
 * @see RFC 6265
 */
const COOKIE = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

/**
 * The rules every source decorator shares: its category, tags and the check of its options. Each
 * source is defined on its own below, so the build reads its FQN and targets.
 * @see RFC 6265
 */
const SOURCE_RULES: Pick<DecoratorSpec<SourceOptions>, 'category' | 'tags' | 'validate'> = {
  category: 'field',
  tags: ['http', 'http-source'],
  validate: (options) => {
    if (options.source === 'cookie' && options.name !== undefined) {
      if (!COOKIE.test(options.name)) {
        throw new DeveloperError(
          'leyyo.http.invalid-cookie',
          `@Cookie needs a cookie name such as 'session', not '${options.name}'`,
          {
            cookie: options.name,
            hint: 'A cookie name is an RFC 6265 token; a name with spaces or separators can never match a cookie the client sends.',
            fix: "Give the cookie's name without spaces, quotes or separators: @Cookie('session').",
          },
        );
      }
    } else if (options.name !== undefined && !HEADER.test(options.name)) {
      throw new DeveloperError(
        'leyyo.http.invalid-header',
        `@Header needs a header name such as 'Accept-Language', not '${options.name}'`,
        {
          header: options.name,
          hint: 'A header name is letters, digits and dashes; another name can never match a header of the request.',
          fix: "Give the header's name, e.g. @Header('Accept-Language'), or leave it out to use the field's name.",
        },
      );
    }
    if (
      options.maxSizeBytes !== undefined &&
      (!Number.isInteger(options.maxSizeBytes) || options.maxSizeBytes <= 0)
    ) {
      throw new DeveloperError(
        'leyyo.http.invalid-upload',
        '@Upload needs a positive maxSizeBytes',
        {
          maxSizeBytes: options.maxSizeBytes,
          hint: 'maxSizeBytes is the largest file the field takes, in bytes; it must be a positive integer.',
          fix: 'Give a positive whole number of bytes, e.g. @Upload({ maxSizeBytes: 5 * 1024 * 1024 }), or leave it out for no limit of its own.',
        },
      );
    }
    if (
      options.maxCount !== undefined &&
      (!Number.isInteger(options.maxCount) || options.maxCount <= 0)
    ) {
      throw new DeveloperError('leyyo.http.invalid-upload', '@Upload needs a positive maxCount', {
        maxCount: options.maxCount,
        hint: 'maxCount is the most files the field takes; it must be a positive integer.',
        fix: 'Give a positive whole number, e.g. @Upload({ maxCount: 5 }), or leave it out for the limit of the form.',
      });
    }
  },
};

const pathDef = builtin('leyyo.http.Path', () =>
  registry.define<SourceOptions>({
    fqn: 'leyyo.http.Path',
    targets: ['field', 'accessor'],
    ...SOURCE_RULES,
  }),
);
const queryDef = builtin('leyyo.http.Query', () =>
  registry.define<SourceOptions>({
    fqn: 'leyyo.http.Query',
    targets: ['field', 'accessor'],
    ...SOURCE_RULES,
  }),
);
const headerDef = builtin('leyyo.http.Header', () =>
  registry.define<SourceOptions>({
    fqn: 'leyyo.http.Header',
    targets: ['field', 'accessor'],
    ...SOURCE_RULES,
  }),
);
const cookieDef = builtin('leyyo.http.Cookie', () =>
  registry.define<SourceOptions>({
    fqn: 'leyyo.http.Cookie',
    targets: ['field', 'accessor'],
    ...SOURCE_RULES,
  }),
);
const bodyDef = builtin('leyyo.http.Body', () =>
  registry.define<SourceOptions>({
    fqn: 'leyyo.http.Body',
    targets: ['field', 'accessor'],
    ...SOURCE_RULES,
  }),
);
const uploadDef = builtin('leyyo.http.Upload', () =>
  registry.define<SourceOptions>({
    fqn: 'leyyo.http.Upload',
    targets: ['field', 'accessor'],
    ...SOURCE_RULES,
  }),
);

// A field has one source.
pathDef.conflicts(queryDef, headerDef, cookieDef, bodyDef, uploadDef);
queryDef.conflicts(headerDef, cookieDef, bodyDef, uploadDef);
headerDef.conflicts(cookieDef, bodyDef, uploadDef);
cookieDef.conflicts(bodyDef, uploadDef);
bodyDef.conflicts(uploadDef);

/** The field is a path parameter of the route (`/orders/:orderId` → `orderId`). */
export const Path = pathDef.factory(() => pathDef.decorate({ source: 'path' }));
/** The field is a query parameter. */
export const Query = queryDef.factory(() => queryDef.decorate({ source: 'query' }));
/** The field is a request header, by default the field's own name: `@Header('Accept-Language')`. */
export const Header = headerDef.factory((name?: string) =>
  headerDef.decorate(name === undefined ? { source: 'header' } : { source: 'header', name }),
);
/**
 * The field is a request cookie, by default the field's own name: `@Cookie('session')`. Cookie
 * names are case-sensitive and kept as given.
 */
export const Cookie = cookieDef.factory((name?: string) =>
  cookieDef.decorate(name === undefined ? { source: 'cookie' } : { source: 'cookie', name }),
);
/** The field is in the body (JSON, or a field of a multipart form). */
export const Body = bodyDef.factory(() => bodyDef.decorate({ source: 'body' }));
/**
 * The field is a file of a multipart form, under the field's name; its type is
 * `leyyo.http.HttpFile` (or a list of them).
 */
export const Upload = uploadDef.factory((options: UploadOptions = {}) =>
  uploadDef.decorate({ ...options, source: 'upload' }),
);

/** The sources the class's fields declare, by field. */
export function declaredSourcesOf(cls: AnyClass): ReadonlyMap<string, FieldSource> {
  const out = new Map<string, FieldSource>();
  for (const entry of registry.decoratorsOf(cls, { tags: ['http-source'] })) {
    if (entry.member === undefined) {
      continue;
    }
    const options = entry.options as SourceOptions;
    out.set(entry.member, {
      ...options,
      field: entry.member,
      key: keyOf(options, entry.member),
      isExplicit: true,
    });
  }
  return out;
}

function keyOf(options: SourceOptions, member: string): string {
  switch (options.source) {
    case 'header':
      return (options.name ?? member).toLowerCase();
    case 'cookie':
      return options.name ?? member;
    case 'path':
    case 'query':
    case 'body':
    case 'upload':
      return member;
  }
}

/** Methods whose fields go to the query by default; the others put them in the body. */
const QUERY_METHODS: readonly HttpMethod[] = ['GET', 'HEAD', 'DELETE', 'OPTIONS'];

/**
 * The source of every field of a route's input, the same for the server (where it reads a field)
 * and the client (where it writes it): the declared one, else a path parameter of the route,
 * else the query for `GET`, `HEAD`, `DELETE` and `OPTIONS` and the body for the others.
 * @throws {DeveloperError} `leyyo.http.unknown-path-param` for a `@Path` field the path lacks.
 */
export function sourcesOf(route: HttpRoute, cls: AnyClass): FieldSource[] {
  const declared = declaredSourcesOf(cls);
  for (const source of declared.values()) {
    if (source.source === 'path' && !route.params.includes(source.field)) {
      throw new DeveloperError(
        'leyyo.http.unknown-path-param',
        `${cls.name}.${source.field} is a path parameter, but ${route.path} has no :${source.field}`,
        {
          field: source.field,
          path: route.path,
          target: cls.name,
          hint: 'A @Path field is read from a parameter of the route path with the same name; this path has none.',
          fix: `Add :${source.field} to the path of the route (e.g. '/:${source.field}'), or move ${cls.name}.${source.field} to the query or the body (@Query, @Body).`,
        },
      );
    }
  }
  const fallback: HttpSource = QUERY_METHODS.includes(route.method) ? 'query' : 'body';
  return fieldsOf(cls).map(
    (field) =>
      declared.get(field.name) ?? {
        field: field.name,
        key: field.name,
        source: route.params.includes(field.name) ? 'path' : fallback,
        isExplicit: false,
      },
  );
}
