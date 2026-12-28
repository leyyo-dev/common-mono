import { BaseError } from './base.error.ts';
import { ErrorDef } from './error-def.ts';
import { errorPool } from './error-pool.ts';
import { FQN } from '../leyyo/namespace.ts';

/**
 * Base of the errors with an HTTP status: one class per assigned 4xx and 5xx status. It has no
 * status itself, so handlers answer it with 500; it is for `instanceof` checks and as a fallback,
 * never thrown bare. A case that callers must recognize gets a subclass of the matching class
 * (`class OrderLockedError extends LockedError {}`), which inherits the status.
 * @see RFC 9110 15
 */
@ErrorDef(FQN)
export class HttpError extends BaseError {}

/** 400 Bad Request: the request is malformed or cannot be read. */
@ErrorDef(FQN, {
  status: 400,
  message: 'Bad Request',
})
export class BadRequestError extends HttpError {}

/** 401 Unauthorized: the caller is not authenticated. */
@ErrorDef(FQN, {
  status: 401,
  message: 'Unauthorized',
  group: 'security',
})
export class UnauthorizedError extends HttpError {}

/** 402 Payment Required: the action needs a payment. */
@ErrorDef(FQN, {
  status: 402,
  message: 'Payment Required',
})
export class PaymentRequiredError extends HttpError {}

/** 403 Forbidden: the caller is authenticated but not allowed. */
@ErrorDef(FQN, {
  status: 403,
  message: 'Forbidden',
  group: 'security',
})
export class ForbiddenError extends HttpError {}

/** 404 Not Found: the target does not exist. */
@ErrorDef(FQN, {
  status: 404,
  message: 'Not Found',
})
export class NotFoundError extends HttpError {}

/** 405 Method Not Allowed: the target does not take this method. */
@ErrorDef(FQN, {
  status: 405,
  message: 'Method Not Allowed',
})
export class MethodNotAllowedError extends HttpError {}

/** 406 Not Acceptable: no answer fits what the caller accepts. */
@ErrorDef(FQN, {
  status: 406,
  message: 'Not Acceptable',
})
export class NotAcceptableError extends HttpError {}

/** 407 Proxy Authentication Required: the caller must authenticate with the proxy. */
@ErrorDef(FQN, {
  status: 407,
  message: 'Proxy Authentication Required',
  group: 'security',
})
export class ProxyAuthenticationRequiredError extends HttpError {}

/** 408 Request Timeout: the request did not arrive in time. */
@ErrorDef(FQN, {
  status: 408,
  message: 'Request Timeout',
})
export class RequestTimeoutError extends HttpError {}

/** 409 Conflict: the request conflicts with the current state of the target. */
@ErrorDef(FQN, {
  status: 409,
  message: 'Conflict',
})
export class ConflictError extends HttpError {}

/** 410 Gone: the target existed but is gone for good. */
@ErrorDef(FQN, {
  status: 410,
  message: 'Gone',
})
export class GoneError extends HttpError {}

/** 411 Length Required: the request needs a Content-Length. */
@ErrorDef(FQN, {
  status: 411,
  message: 'Length Required',
})
export class LengthRequiredError extends HttpError {}

/** 412 Precondition Failed: a precondition in the request headers does not hold. */
@ErrorDef(FQN, {
  status: 412,
  message: 'Precondition Failed',
})
export class PreconditionFailedError extends HttpError {}

/** 413 Content Too Large: the request body is larger than allowed. */
@ErrorDef(FQN, {
  status: 413,
  message: 'Content Too Large',
})
export class ContentTooLargeError extends HttpError {}

/** 414 URI Too Long: the request URI is longer than allowed. */
@ErrorDef(FQN, {
  status: 414,
  message: 'URI Too Long',
})
export class UriTooLongError extends HttpError {}

/** 415 Unsupported Media Type: the body has a media type the target does not take. */
@ErrorDef(FQN, {
  status: 415,
  message: 'Unsupported Media Type',
})
export class UnsupportedMediaTypeError extends HttpError {}

/** 416 Range Not Satisfiable: the requested range is outside the target. */
@ErrorDef(FQN, {
  status: 416,
  message: 'Range Not Satisfiable',
})
export class RangeNotSatisfiableError extends HttpError {}

/** 417 Expectation Failed: the Expect header cannot be met. */
@ErrorDef(FQN, {
  status: 417,
  message: 'Expectation Failed',
})
export class ExpectationFailedError extends HttpError {}

/** 421 Misdirected Request: the request reached a server that cannot answer it. */
@ErrorDef(FQN, {
  status: 421,
  message: 'Misdirected Request',
})
export class MisdirectedRequestError extends HttpError {}

/** 422 Unprocessable Content: the body can be read but its values are not valid. */
@ErrorDef(FQN, {
  status: 422,
  message: 'Unprocessable Content',
  group: 'validation',
})
export class UnprocessableContentError extends HttpError {}

/** 423 Locked: the target is locked. */
@ErrorDef(FQN, {
  status: 423,
  message: 'Locked',
})
export class LockedError extends HttpError {}

/** 424 Failed Dependency: the action failed because another one failed. */
@ErrorDef(FQN, {
  status: 424,
  message: 'Failed Dependency',
})
export class FailedDependencyError extends HttpError {}

/** 425 Too Early: the request may be replayed and is refused. */
@ErrorDef(FQN, {
  status: 425,
  message: 'Too Early',
})
export class TooEarlyError extends HttpError {}

/** 426 Upgrade Required: the caller must switch to another protocol. */
@ErrorDef(FQN, {
  status: 426,
  message: 'Upgrade Required',
})
export class UpgradeRequiredError extends HttpError {}

/** 428 Precondition Required: the target needs a conditional request. */
@ErrorDef(FQN, {
  status: 428,
  message: 'Precondition Required',
})
export class PreconditionRequiredError extends HttpError {}

/** 429 Too Many Requests: the caller sent too many requests in a given time. */
@ErrorDef(FQN, {
  status: 429,
  message: 'Too Many Requests',
})
export class TooManyRequestsError extends HttpError {}

/** 431 Request Header Fields Too Large: the request headers are larger than allowed. */
@ErrorDef(FQN, {
  status: 431,
  message: 'Request Header Fields Too Large',
})
export class RequestHeaderFieldsTooLargeError extends HttpError {}

/** 451 Unavailable For Legal Reasons: the target cannot be served for legal reasons. */
@ErrorDef(FQN, {
  status: 451,
  message: 'Unavailable For Legal Reasons',
})
export class UnavailableForLegalReasonsError extends HttpError {}

/** 500 Internal Server Error: an unexpected failure on the server. */
@ErrorDef(FQN, {
  status: 500,
  message: 'Internal Server Error',
})
export class InternalServerError extends HttpError {}

/** 501 Not Implemented: the server does not support the action. */
@ErrorDef(FQN, {
  status: 501,
  message: 'Not Implemented',
})
export class NotImplementedError extends HttpError {}

/** 502 Bad Gateway: an upstream server gave an invalid answer. */
@ErrorDef(FQN, {
  status: 502,
  message: 'Bad Gateway',
  group: 'connection',
})
export class BadGatewayError extends HttpError {}

/** 503 Service Unavailable: the service cannot answer now (overload, maintenance, a dependency down). */
@ErrorDef(FQN, {
  status: 503,
  message: 'Service Unavailable',
  group: 'connection',
})
export class ServiceUnavailableError extends HttpError {}

/** 504 Gateway Timeout: an upstream server did not answer in time. */
@ErrorDef(FQN, {
  status: 504,
  message: 'Gateway Timeout',
  group: 'connection',
})
export class GatewayTimeoutError extends HttpError {}

/** 505 HTTP Version Not Supported: the HTTP version of the request is not supported. */
@ErrorDef(FQN, {
  status: 505,
  message: 'HTTP Version Not Supported',
})
export class HttpVersionNotSupportedError extends HttpError {}

/** 506 Variant Also Negotiates: content negotiation of the server is misconfigured. */
@ErrorDef(FQN, {
  status: 506,
  message: 'Variant Also Negotiates',
})
export class VariantAlsoNegotiatesError extends HttpError {}

/** 507 Insufficient Storage: the server cannot store what the action needs. */
@ErrorDef(FQN, {
  status: 507,
  message: 'Insufficient Storage',
})
export class InsufficientStorageError extends HttpError {}

/** 508 Loop Detected: the server found an infinite loop while working on the request. */
@ErrorDef(FQN, {
  status: 508,
  message: 'Loop Detected',
})
export class LoopDetectedError extends HttpError {}

/** 510 Not Extended: the request needs an extension the server does not have. */
@ErrorDef(FQN, {
  status: 510,
  message: 'Not Extended',
})
export class NotExtendedError extends HttpError {}

/** 511 Network Authentication Required: the caller must authenticate to the network. */
@ErrorDef(FQN, {
  status: 511,
  message: 'Network Authentication Required',
  group: 'security',
})
export class NetworkAuthenticationRequiredError extends HttpError {}

/** Every class of this file by its status, read-only. */
export const HTTP_ERROR_CLASSES: ReadonlyMap<number, typeof HttpError> = new Map<
  number,
  typeof HttpError
>([
  [400, BadRequestError],
  [401, UnauthorizedError],
  [402, PaymentRequiredError],
  [403, ForbiddenError],
  [404, NotFoundError],
  [405, MethodNotAllowedError],
  [406, NotAcceptableError],
  [407, ProxyAuthenticationRequiredError],
  [408, RequestTimeoutError],
  [409, ConflictError],
  [410, GoneError],
  [411, LengthRequiredError],
  [412, PreconditionFailedError],
  [413, ContentTooLargeError],
  [414, UriTooLongError],
  [415, UnsupportedMediaTypeError],
  [416, RangeNotSatisfiableError],
  [417, ExpectationFailedError],
  [421, MisdirectedRequestError],
  [422, UnprocessableContentError],
  [423, LockedError],
  [424, FailedDependencyError],
  [425, TooEarlyError],
  [426, UpgradeRequiredError],
  [428, PreconditionRequiredError],
  [429, TooManyRequestsError],
  [431, RequestHeaderFieldsTooLargeError],
  [451, UnavailableForLegalReasonsError],
  [500, InternalServerError],
  [501, NotImplementedError],
  [502, BadGatewayError],
  [503, ServiceUnavailableError],
  [504, GatewayTimeoutError],
  [505, HttpVersionNotSupportedError],
  [506, VariantAlsoNegotiatesError],
  [507, InsufficientStorageError],
  [508, LoopDetectedError],
  [510, NotExtendedError],
  [511, NetworkAuthenticationRequiredError],
]);

// A revived error of an unknown class becomes the class of its status (`reviveError`).
for (const [status, ctor] of HTTP_ERROR_CLASSES) {
  errorPool.registerStatus(status, ctor);
}

/** Finds the error class of an HTTP status. */
export class HttpErrorRegistry {
  /**
   * The class of the status, or `undefined` for a status without one (e.g. 418 or a 2xx):
   * `const ErrorClass = httpErrorRegistry.find(status) ?? HttpError`.
   */
  find(status: number): typeof HttpError | undefined {
    return HTTP_ERROR_CLASSES.get(status);
  }
}

/** The registry of the HTTP error classes. */
export const httpErrorRegistry: HttpErrorRegistry = new HttpErrorRegistry();
