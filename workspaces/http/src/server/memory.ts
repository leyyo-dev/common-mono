import type { ProviderFactory } from '@leyyo/core';
import type { HttpFile } from '../contract/file.ts';
import type { HttpMethod } from '../contract/route.ts';
import { errorReply, RouteNotFoundError } from './errors.ts';
import {
  HttpServerProvider,
  HttpServerSetup,
  type HttpAddress,
  type HttpProviderRoute,
  type HttpReply,
  type HttpServerSetupOptions,
} from './provider.ts';

/** A request given to `MemoryHttpProvider.inject`; the parts left out are empty. */
export interface InjectedRequest {
  readonly method: HttpMethod;
  /** The path with an optional query string: `/orders?limit=5`. */
  readonly path: string;
  readonly query?: Readonly<Record<string, string | readonly string[]>>;
  /** Header names in any case. */
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: unknown;
  readonly files?: Readonly<Record<string, readonly HttpFile[]>>;
}

interface CompiledRoute {
  readonly route: HttpProviderRoute;
  readonly pattern: RegExp;
  readonly names: readonly string[];
}

/** A path with `:param` segments as a regular expression capturing the parameters. */
function compilePath(path: string): { readonly pattern: RegExp; readonly names: string[] } {
  const names: string[] = [];
  const source = path
    .split('/')
    .map((segment) => {
      if (segment.startsWith(':')) {
        names.push(segment.slice(1));
        return '([^/]+)';
      }
      return segment.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { pattern: new RegExp(`^${source}/?$`), names };
}

/** The setup of `MemoryHttpProvider`. */
export class MemoryHttpSetup extends HttpServerSetup<MemoryHttpProvider> {}

/**
 * An HTTP server without a network, for tests: `inject` answers a request through the same
 * routes, input pipeline and answers as a real server; `listen` and `close` do nothing.
 */
export class MemoryHttpProvider extends HttpServerProvider<undefined> {
  readonly native = undefined;
  readonly #routes: CompiledRoute[] = [];

  /** The setup of an in-memory HTTP server: `.http(...)`, `.attach()`. */
  static create(name?: string): MemoryHttpSetup {
    const factory: ProviderFactory<MemoryHttpProvider, HttpServerSetupOptions> = (o, n) =>
      new MemoryHttpProvider(n, o);
    return new MemoryHttpSetup(name, factory);
  }

  protected constructor(name: string | undefined, options: Readonly<HttpServerSetupOptions>) {
    super('memory', name, options.http);
  }

  /** Registers a route; called for every route before `listen`. */
  addRoute(route: HttpProviderRoute): void {
    this.#routes.push({ route, ...compilePath(route.path) });
  }

  /** Starts listening; the routes are registered by then. */
  listen(): Promise<HttpAddress> {
    return Promise.resolve({ host: this.host, port: this.port });
  }

  /** Stops taking requests and waits for the running ones. */
  close(): Promise<void> {
    return Promise.resolve();
  }

  /** Answers a request without a network. */
  async inject(request: InjectedRequest): Promise<HttpReply> {
    const [path = '/', search = ''] = request.path.split('?', 2);
    for (const { route, pattern, names } of this.#routes) {
      const match = route.method === request.method ? pattern.exec(path) : null;
      if (match === null) {
        continue;
      }
      const query: Record<string, string | readonly string[]> = {};
      for (const [key, value] of new URLSearchParams(search)) {
        const known = query[key];
        query[key] =
          known === undefined ? value : [...(typeof known === 'string' ? [known] : known), value];
      }
      return route.handle({
        method: request.method,
        path,
        params: Object.fromEntries(
          names.map((name, index) => [name, decodeURIComponent(match[index + 1] ?? '')]),
        ),
        query: { ...query, ...request.query },
        headers: Object.fromEntries(
          Object.entries(request.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value]),
        ),
        body: request.body,
        files: request.files ?? {},
      });
    }
    return errorReply(new RouteNotFoundError({ method: request.method, path }));
  }
}
