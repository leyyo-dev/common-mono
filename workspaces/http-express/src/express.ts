import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import busboy from 'busboy';
import express, { type Express, type Request, type Response } from 'express';
import { BaseError, type ProviderFactory } from '@leyyo/core';
import type { HttpFile } from '@leyyo/http';
import {
  BodyTooLargeError,
  errorReply,
  HttpServerProvider,
  HttpServerSetup,
  InvalidBodyError,
  RouteNotFoundError,
  UploadTooLargeError,
  type HttpAddress,
  type HttpProviderRoute,
  type HttpReply,
  type HttpRequest,
  type HttpServerSetupOptions,
} from '@leyyo/http/server';

/** Options of `.express(...)`. */
export interface ExpressOptions {
  /** Express settings, e.g. `{ 'trust proxy': true }`; `query parser` stays Leyyo's. */
  readonly settings?: Readonly<Record<string, unknown>>;
}

/** Options an Express server setup collects. */
export interface ExpressSetupOptions extends HttpServerSetupOptions {
  readonly express?: ExpressOptions;
}

/** The setup of `ExpressProvider`. */
export class ExpressSetup extends HttpServerSetup<ExpressProvider, ExpressSetupOptions> {
  /** Express's own options. */
  express(options: ExpressOptions): this {
    return this.set('express', options);
  }
}

type RouteMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** What a request's body became: JSON or form fields, and the files of a multipart form. */
interface ReadBody {
  readonly body: unknown;
  readonly files: Readonly<Record<string, readonly HttpFile[]>>;
}

const NO_BODY: ReadBody = { body: undefined, files: {} };

/** Reads the whole stream, refusing more than `limitBytes`. */
async function readText(req: IncomingMessage, limitBytes: number): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = chunk as Buffer;
    size += buffer.length;
    if (size > limitBytes) {
      throw new BodyTooLargeError({ limitBytes });
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Reads a multipart form with busboy: fields into the body, files buffered into `File`s. */
function readMultipart(req: IncomingMessage, limitBytes: number): Promise<ReadBody> {
  return new Promise((resolve, reject) => {
    const fields: Record<string, unknown> = {};
    const files: Record<string, HttpFile[]> = {};
    let total = 0;
    let failure: BaseError | undefined;
    let parser: busboy.Busboy;
    try {
      parser = busboy({ headers: req.headers, limits: { fileSize: limitBytes } });
    } catch (e) {
      reject(InvalidBodyError.from(e));
      return;
    }
    parser.on('field', (name, value) => {
      const known = fields[name];
      fields[name] =
        known === undefined
          ? value
          : [...(Array.isArray(known) ? (known as unknown[]) : [known]), value];
    });
    parser.on('file', (name, stream, info) => {
      const chunks: Buffer[] = [];
      stream.on('data', (chunk: Buffer) => {
        total += chunk.length;
        if (total > limitBytes) {
          failure ??= new UploadTooLargeError({ field: name, maxSizeBytes: limitBytes });
        } else {
          chunks.push(chunk);
        }
      });
      stream.on('limit', () => {
        failure ??= new UploadTooLargeError({ field: name, maxSizeBytes: limitBytes });
      });
      stream.on('end', () => {
        // A copy into a plain ArrayBuffer, as `File` takes.
        const content = new Uint8Array(Buffer.concat(chunks));
        (files[name] ??= []).push(
          new File([content], info.filename ?? name, { type: info.mimeType }),
        );
      });
    });
    parser.on('error', (e: unknown) => {
      reject(InvalidBodyError.from(e));
    });
    parser.on('close', () => {
      if (failure === undefined) {
        resolve({ body: fields, files });
      } else {
        reject(failure);
      }
    });
    req.pipe(parser);
  });
}

function headersOf(req: Request): Record<string, string> {
  return Object.fromEntries(
    Object.entries(req.headers).flatMap(([name, value]) =>
      value === undefined ? [] : [[name, Array.isArray(value) ? value.join(', ') : value]],
    ),
  );
}

function write(res: Response, reply: HttpReply): void {
  res.status(reply.status);
  for (const [name, value] of Object.entries(reply.headers)) {
    res.setHeader(name, value);
  }
  if (reply.body === undefined) {
    res.end();
  } else {
    res.type('application/json').send(JSON.stringify(reply.body));
  }
}

/**
 * Serves the routes of `@leyyo/http` with Express: `ExpressProvider.create().express({ settings })
 * .http({ port, contextPath }).attach()`. Leyyo reads the bodies itself (JSON up to
 * `bodyLimitBytes`, multipart forms with busboy up to `uploadLimitBytes`), so no Express body
 * parser is needed; `native` is the Express application.
 */
export class ExpressProvider extends HttpServerProvider<Express> {
  readonly native: Express;
  #server: Server | undefined;

  /** The setup of an Express server: `.express(...)`, `.http(...)`, `.attach()`. */
  static create(name?: string): ExpressSetup {
    const factory: ProviderFactory<ExpressProvider, ExpressSetupOptions> = (o, n) =>
      new ExpressProvider(n, o);
    return new ExpressSetup(name, factory);
  }

  protected constructor(name: string | undefined, options: Readonly<ExpressSetupOptions>) {
    super('express', name, options.http);
    this.native = express();
    this.native.disable('x-powered-by');
    for (const [key, value] of Object.entries(options.express?.settings ?? {})) {
      this.native.set(key, value);
    }
    // Query values are strings or lists of strings; the input pipeline casts them.
    this.native.set('query parser', 'simple');
  }

  /** Registers a route; called for every route before `listen`. */
  addRoute(route: HttpProviderRoute): void {
    this.native[route.method.toLowerCase() as RouteMethod](route.path, (req, res) => {
      void this.#serve(route, req, res);
    });
  }

  /** Starts listening; the routes are registered by then. */
  async listen(): Promise<HttpAddress> {
    this.native.use((req, res) => {
      write(res, errorReply(new RouteNotFoundError({ method: req.method, path: req.path })));
    });
    const server = createServer(this.native);
    this.#server = server;
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(this.port, this.host, () => {
        resolve();
      });
    });
    const address = server.address() as AddressInfo;
    return { host: address.address, port: address.port };
  }

  /** Stops taking requests and waits for the running ones. */
  async close(): Promise<void> {
    const server = this.#server;
    if (server === undefined) {
      return;
    }
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
      server.closeIdleConnections();
    });
    this.#server = undefined;
  }

  async #serve(route: HttpProviderRoute, req: Request, res: Response): Promise<void> {
    let read: ReadBody;
    try {
      read = await this.#read(req);
    } catch (e) {
      write(res, errorReply(BaseError.cast(e)));
      return;
    }
    const request: HttpRequest = {
      method: route.method,
      path: req.path,
      params: req.params as Record<string, string>,
      query: req.query as Record<string, string | readonly string[]>,
      headers: headersOf(req),
      body: read.body,
      files: read.files,
      ...(req.ip === undefined ? {} : { ip: req.ip }),
    };
    write(res, await route.handle(request));
  }

  async #read(req: Request): Promise<ReadBody> {
    const type = req.headers['content-type'] ?? '';
    if (type.startsWith('multipart/form-data')) {
      return readMultipart(req, this.uploadLimitBytes);
    }
    const text = await readText(req, this.bodyLimitBytes);
    if (text === '') {
      return NO_BODY;
    }
    if (!type.includes('json')) {
      // Only JSON and multipart bodies are read; others are kept as text.
      return { body: text, files: {} };
    }
    try {
      return { body: JSON.parse(text) as unknown, files: {} };
    } catch (e) {
      throw InvalidBodyError.from(e);
    }
  }
}
