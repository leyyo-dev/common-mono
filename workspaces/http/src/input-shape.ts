import { typeRecords } from '@leyyo/core';
import type { HttpMethod, HttpRoute } from './route.ts';
import { sourcesOf, type FieldSource, type HttpSource } from './source.ts';

/**
 * How the input of a route maps to the parts of a request, the same for the server (where it
 * reads the input) and the remote client (where it writes it), worked out once per route:
 * - `request`: the route has no input type (`@RawInput`, or a handler that takes none); the server
 *   hands the request over as it is;
 * - `fields`: an object whose fields each have a source (a DTO class, or an interface or type
 *   alias with fields in `types.json`): a `:param` of the path by its name, else the query or the
 *   body by the method, a decorated field of a class from its own source;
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
   * to the path when the path names it, else to `defaultSource`.
   * @param route The route, as `routesOf` gives it.
   * @param defaultSource Where a field without a source of its own goes: by default the query for
   * `GET` and `DELETE` and the body for the other methods, as `sourcesOf` does for a class.
   * @throws {DeveloperError} `leyyo.http.unknown-path-param` for a `@Path` field the path lacks.
   */
  of(route: HttpRoute, defaultSource?: HttpSource): InputShape;
  /** Where the fields of a route's input go when nothing else says: the query or the body. */
  defaultSourceOf(method: HttpMethod): HttpSource;
}

/** Methods whose fields go to the query by default; the others put them in the body. */
const QUERY_METHODS: readonly HttpMethod[] = ['GET', 'DELETE'];

/** The name of a recorded type without its type arguments: `velo.Page<velo.Order>` → `velo.Page`. */
const BASE_NAME = /^[^<]+/;

class InputShapesImpl implements InputShapes {
  of(route: HttpRoute, defaultSource = this.defaultSourceOf(route.method)): InputShape {
    const cls = route.inputClass;
    if (cls !== undefined) {
      return { kind: 'fields', sources: sourcesOf(route, cls), name: cls.name };
    }
    const node = route.input;
    if (node === undefined) {
      return { kind: 'request', sources: [], name: undefined };
    }
    const fields = node.kind === 'ref' ? this._fieldsOf(node.name, new Set()) : undefined;
    if (fields === undefined || node.kind !== 'ref') {
      return { kind: 'value', sources: [], name: undefined };
    }
    return {
      kind: 'fields',
      sources: fields.map((field) => ({
        field,
        key: field,
        source: route.params.includes(field) ? 'path' : defaultSource,
        isExplicit: false,
      })),
      name: node.name,
    };
  }

  defaultSourceOf(method: HttpMethod): HttpSource {
    return QUERY_METHODS.includes(method) ? 'query' : 'body';
  }

  /**
   * The field names of a recorded type and of the types it extends; `undefined` when the type has
   * no record or its record has no fields (an alias of a union).
   */
  private _fieldsOf(fqn: string, seen: Set<string>): string[] | undefined {
    const name = BASE_NAME.exec(fqn)?.[0].trim() ?? fqn;
    if (seen.has(name)) {
      return [];
    }
    seen.add(name);
    const record = typeRecords.find(name);
    if (record === undefined || (record.fields === undefined && record.extends === undefined)) {
      return undefined;
    }
    const inherited = (record.extends ?? []).flatMap(
      (parent) => this._fieldsOf(parent, seen) ?? [],
    );
    return [...new Set([...inherited, ...Object.keys(record.fields ?? {})])];
  }
}

/** The shapes of route inputs, shared by the server and the remote client. */
export const inputShapes: InputShapes = new InputShapesImpl();
