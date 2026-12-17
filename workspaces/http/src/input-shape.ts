import { typeRecords, type TypeRecordField } from '@leyyo/core';
import type { HttpMethod, HttpRoute } from './route.ts';
import { sourcesOf, type FieldSource, type HttpSource } from './source.ts';

/**
 * How the input of a route maps to the parts of a request, the same for the server (where it
 * reads the input) and the remote client (where it writes it), worked out once per route:
 * - `request`: the route has no input type (`@RawInput`, or a handler that takes none); the server
 *   hands the request over as it is;
 * - `fields`: an object whose fields each have a source (a DTO class, or an interface or type
 *   alias with fields in `types.json`): a `:param` of the path by its name, else the query or the
 *   body by the method; a decorated field of a class, or a field of an interface marked
 *   `InHeader<T>` / `InCookie<T>` (server-330), from its own source;
 * - `value`: a type without recorded fields (`unknown`, a string, a union): the query or the body
 *   as it is, with the path parameters added by name when it is an object.
 */
export interface InputShape {
  readonly kind: 'request' | 'fields' | 'value';
  /** The source of every field, for `fields`; empty otherwise. */
  readonly sources: readonly FieldSource[];
  /** The name of the input type (a class name or an FQN), for messages; `undefined` for `request`. */
  readonly name: string | undefined;
}

/** The shape of the input of a route (server-314, common-1288). */
export interface InputShapes {
  /**
   * The shape of the input of `route`. The fields of an interface input are read from its record
   * in `types.json` and those of the types it extends; none of them has a decorator, so each goes
   * to the header or the cookie its record names (`InHeader<T>`, `InCookie<T>`), else to the path
   * when the path names it, else to `defaultSource`.
   * @param route The route, as `routesOf` gives it.
   * @param defaultSource Where a field without a source of its own goes: by default the query for
   * `GET` and `DELETE` and the body for the other methods, as `sourcesOf` does for a class.
   * @param mediaType The media type of the body, without parameters: the shape of its type when
   * the route has one for it (`HttpRoute.inputFor`, common-1987), else of the main input type.
   * @throws {DeveloperError} `leyyo.http.unknown-path-param` for a `@Path` field the path lacks;
   * `leyyo.http.whole-body-conflict` for a whole-body field beside other body fields.
   */
  of(route: HttpRoute, defaultSource?: HttpSource, mediaType?: string): InputShape;
  /** Where the fields of a route's input go when nothing else says: the query or the body. */
  defaultSourceOf(method: HttpMethod): HttpSource;
}

/** Methods whose fields go to the query by default; the others put them in the body. */
const QUERY_METHODS: readonly HttpMethod[] = ['GET', 'HEAD', 'DELETE', 'OPTIONS'];

/** The name of a recorded type without its type arguments: `velo.Page<velo.Order>` → `velo.Page`. */
const BASE_NAME = /^[^<]+/;

class InputShapesImpl implements InputShapes {
  of(
    route: HttpRoute,
    defaultSource = this.defaultSourceOf(route.method),
    mediaType?: string,
  ): InputShape {
    const other = mediaType === undefined ? undefined : route.inputFor.get(mediaType);
    const cls = other === undefined ? route.inputClass : other.inputClass;
    if (cls !== undefined) {
      return { kind: 'fields', sources: sourcesOf(route, cls), name: cls.name };
    }
    const node = other === undefined ? route.input : other.input;
    if (node === undefined) {
      return { kind: 'request', sources: [], name: undefined };
    }
    const fields = node.kind === 'ref' ? this._fieldsOf(node.name, new Set()) : undefined;
    if (fields === undefined || node.kind !== 'ref') {
      return { kind: 'value', sources: [], name: undefined };
    }
    return {
      kind: 'fields',
      sources: [...fields].map(([field, record]): FieldSource => {
        const marked = record.source;
        if (marked !== undefined) {
          const name = marked.name ?? field;
          return {
            field,
            key: marked.from === 'header' ? name.toLowerCase() : name,
            source: marked.from,
            isExplicit: true,
          };
        }
        return {
          field,
          key: field,
          source: route.params.includes(field) ? 'path' : defaultSource,
          isExplicit: false,
        };
      }),
      name: node.name,
    };
  }

  defaultSourceOf(method: HttpMethod): HttpSource {
    return QUERY_METHODS.includes(method) ? 'query' : 'body';
  }

  /**
   * The fields of a recorded type and of the types it extends, by name (a field of the type itself
   * over an inherited one); `undefined` when the type has no record or its record has no fields
   * (an alias of a union).
   */
  private _fieldsOf(fqn: string, seen: Set<string>): Map<string, TypeRecordField> | undefined {
    const name = BASE_NAME.exec(fqn)?.[0].trim() ?? fqn;
    if (seen.has(name)) {
      return new Map();
    }
    seen.add(name);
    const record = typeRecords.find(name);
    if (record === undefined || (record.fields === undefined && record.extends === undefined)) {
      return undefined;
    }
    const out = new Map<string, TypeRecordField>();
    for (const parent of record.extends ?? []) {
      for (const [field, value] of this._fieldsOf(parent, seen) ?? []) {
        out.set(field, value);
      }
    }
    for (const [field, value] of Object.entries(record.fields ?? {})) {
      out.set(field, value);
    }
    return out;
  }
}

/** The shapes of route inputs, shared by the server and the remote client. */
export const inputShapes: InputShapes = new InputShapesImpl();
