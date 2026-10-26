import type { HttpProviderRoute } from './provider.ts';

/** A route found for a request, with its path parameters. */
export interface RouteMatch {
  readonly route: HttpProviderRoute;
  readonly params: Readonly<Record<string, string>>;
}

interface CompiledRoute {
  readonly route: HttpProviderRoute;
  readonly pattern: RegExp;
  readonly names: readonly string[];
}

/**
 * Finds the route of a request, for providers without a router of their own (`node:http`,
 * function platforms). Paths have `:param` segments; a trailing slash is ignored.
 */
export class HttpRouter {
  readonly #routes: CompiledRoute[] = [];

  /** Adds a route. */
  add(route: HttpProviderRoute): void {
    const names: string[] = [];
    const source = route.path
      .split('/')
      .map((segment) => {
        if (segment.startsWith(':')) {
          names.push(segment.slice(1));
          return '([^/]+)';
        }
        return segment.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('/');
    this.#routes.push({ route, pattern: new RegExp(`^${source}/?$`), names });
  }

  /** The route of the method and path (without the query), or `undefined`. */
  match(method: string, path: string): RouteMatch | undefined {
    for (const { route, pattern, names } of this.#routes) {
      const found = route.method === method ? pattern.exec(path) : null;
      if (found !== null) {
        return {
          route,
          params: Object.fromEntries(
            names.map((name, index) => [name, decodeURIComponent(found[index + 1] ?? '')]),
          ),
        };
      }
    }
    return undefined;
  }
}

/** The query of a URL's search part: repeated keys become lists. */
export function parseQuery(search: string): Record<string, string | readonly string[]> {
  const query: Record<string, string | readonly string[]> = {};
  for (const [key, value] of new URLSearchParams(search)) {
    const known = query[key];
    query[key] =
      known === undefined ? value : [...(typeof known === 'string' ? [known] : known), value];
  }
  return query;
}
