// @leyyo/core first: it loads the Symbol.metadata polyfill the decorators below need.
import '@leyyo/core';

export { isHttpFile, type HttpFile } from './contract/file.ts';
export { HttpList, PAGE_LIMITS, PageQuery } from './contract/list.ts';
export {
  contract,
  Delete,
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
  type HttpMethod,
  type HttpRoute,
  type RouteOptions,
} from './contract/route.ts';
export {
  Body,
  declaredSourcesOf,
  Header,
  Path,
  Query,
  Upload,
  type FieldSource,
  type HttpSource,
  type UploadOptions,
} from './contract/source.ts';
