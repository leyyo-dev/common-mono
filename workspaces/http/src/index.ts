// @leyyo/core first: it loads the Symbol.metadata polyfill the decorators below need.
import { packageGuard } from '@leyyo/core';

packageGuard.register('@leyyo/common-http');

export { isHttpFile, type HttpFile } from './file.ts';
export { HttpList, HttpPagination, PAGE_LIMITS, PageQuery } from './list.ts';
export type { HttpPaging } from './list.ts';
export {
  contract,
  Delete,
  EVENT_STREAM_DEFAULTS,
  EventStream,
  Get,
  HTTP_CONTEXTS,
  HttpApi,
  joinPath,
  Patch,
  Post,
  Put,
  routesOf,
  Status,
  Throws,
  type ErrorClass,
  type EventStreamOptions,
  type HttpMethod,
  type HttpRoute,
  type RouteOptions,
} from './route.ts';
export {
  Body,
  declaredSourcesOf,
  Cookie,
  Header,
  Path,
  Query,
  sourcesOf,
  Upload,
  type FieldSource,
  type HttpSource,
  type UploadOptions,
} from './source.ts';
