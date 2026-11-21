import { BaseError } from './base.error.ts';
import { ErrorDef } from './error-def.ts';
import { errorPool } from './error-pool.ts';

/**
 * Base of the errors with an HTTP status: one class per assigned 4xx and 5xx status. It has no
 * status itself, so handlers answer it with 500; it is for `instanceof` checks and as a fallback,
 * never thrown bare. A case that callers must recognize gets a subclass of the matching class
 * (`class OrderLockedError extends LockedError {}`), which inherits the status.
 * @see RFC 9110 15
 */
@ErrorDef({ fqn: 'leyyo.core.HttpError' })
export class HttpError extends BaseError {}

/** 400 Bad Request: the request is malformed or cannot be read. */
@ErrorDef({
  status: 400,
  message: 'Bad Request',
  fqn: 'leyyo.core.BadRequestError',
})
export class BadRequestError extends HttpError {}

/** 401 Unauthorized: the caller is not authenticated. */
@ErrorDef({
  status: 401,
  message: 'Unauthorized',
  fqn: 'leyyo.core.UnauthorizedError',
  group: 'security',
})
export class UnauthorizedError extends HttpError {}

/** 402 Payment Required: the action needs a payment. */
@ErrorDef({
  status: 402,
  message: 'Payment Required',
  fqn: 'leyyo.core.PaymentRequiredError',
})
export class PaymentRequiredError extends HttpError {}

/** 403 Forbidden: the caller is authenticated but not allowed. */
@ErrorDef({
  status: 403,
  message: 'Forbidden',
  fqn: 'leyyo.core.ForbiddenError',
  group: 'security',
})
export class ForbiddenError extends HttpError {}

/** 404 Not Found: the target does not exist. */
@ErrorDef({
  status: 404,
  message: 'Not Found',
  fqn: 'leyyo.core.NotFoundError',
})
export class NotFoundError extends HttpError {}

/** 405 Method Not Allowed: the target does not take this method. */
@ErrorDef({
  status: 405,
  message: 'Method Not Allowed',
  fqn: 'leyyo.core.MethodNotAllowedError',
})
export class MethodNotAllowedError extends HttpError {}

/** 406 Not Acceptable: no answer fits what the caller accepts. */
@ErrorDef({
  status: 406,
  message: 'Not Acceptable',
  fqn: 'leyyo.core.NotAcceptableError',
})
export class NotAcceptableError extends HttpError {}

/** 407 Proxy Authentication Required: the caller must authenticate with the proxy. */
@ErrorDef({
  status: 407,
  message: 'Proxy Authentication Required',
  fqn: 'leyyo.core.ProxyAuthenticationRequiredError',
  group: 'security',
})
export class ProxyAuthenticationRequiredError extends HttpError {}

/** 408 Request Timeout: the request did not arrive in time. */
@ErrorDef({
  status: 408,
  message: 'Request Timeout',
  fqn: 'leyyo.core.RequestTimeoutError',
})
export class RequestTimeoutError extends HttpError {}

/** 409 Conflict: the request conflicts with the current state of the target. */
@ErrorDef({
  status: 409,
  message: 'Conflict',
  fqn: 'leyyo.core.ConflictError',
})
export class ConflictError extends HttpError {}

/** 410 Gone: the target existed but is gone for good. */
@ErrorDef({
  status: 410,
  message: 'Gone',
  fqn: 'leyyo.core.GoneError',
})
export class GoneError extends HttpError {}

/** 411 Length Required: the request needs a Content-Length. */
@ErrorDef({
  status: 411,
  message: 'Length Required',
  fqn: 'leyyo.core.LengthRequiredError',
})
export class LengthRequiredError extends HttpError {}

/** 412 Precondition Failed: a precondition in the request headers does not hold. */
@ErrorDef({
  status: 412,
  message: 'Precondition Failed',
  fqn: 'leyyo.core.PreconditionFailedError',
})
export class PreconditionFailedError extends HttpError {}

/** 413 Content Too Large: the request body is larger than allowed. */
@ErrorDef({
  status: 413,
  message: 'Content Too Large',
  fqn: 'leyyo.core.ContentTooLargeError',
})
export class ContentTooLargeError extends HttpError {}

/** 414 URI Too Long: the request URI is longer than allowed. */
@ErrorDef({
  status: 414,
  message: 'URI Too Long',
  fqn: 'leyyo.core.UriTooLongError',
})
export class UriTooLongError extends HttpError {}

/** 415 Unsupported Media Type: the body has a media type the target does not take. */
@ErrorDef({
  status: 415,
  message: 'Unsupported Media Type',
  fqn: 'leyyo.core.UnsupportedMediaTypeError',
})
export class UnsupportedMediaTypeError extends HttpError {}

/** 416 Range Not Satisfiable: the requested range is outside the target. */
@ErrorDef({
  status: 416,
  message: 'Range Not Satisfiable',
  fqn: 'leyyo.core.RangeNotSatisfiableError',
})
export class RangeNotSatisfiableError extends HttpError {}

/** 417 Expectation Failed: the Expect header cannot be met. */
@ErrorDef({
  status: 417,
  message: 'Expectation Failed',
  fqn: 'leyyo.core.ExpectationFailedError',
})
export class ExpectationFailedError extends HttpError {}

/** 421 Misdirected Request: the request reached a server that cannot answer it. */
@ErrorDef({
  status: 421,
  message: 'Misdirected Request',
  fqn: 'leyyo.core.MisdirectedRequestError',
})
export class MisdirectedRequestError extends HttpError {}

/** 422 Unprocessable Content: the body can be read but its values are not valid. */
@ErrorDef({
  status: 422,
  message: 'Unprocessable Content',
  fqn: 'leyyo.core.UnprocessableContentError',
  group: 'validation',
})
export class UnprocessableContentError extends HttpError {}

/** 423 Locked: the target is locked. */
@ErrorDef({
  status: 423,
  message: 'Locked',
  fqn: 'leyyo.core.LockedError',
})
export class LockedError extends HttpError {}

/** 424 Failed Dependency: the action failed because another one failed. */
@ErrorDef({
  status: 424,
  message: 'Failed Dependency',
  fqn: 'leyyo.core.FailedDependencyError',
})
export class FailedDependencyError extends HttpError {}

/** 425 Too Early: the request may be replayed and is refused. */
@ErrorDef({
  status: 425,
  message: 'Too Early',
  fqn: 'leyyo.core.TooEarlyError',
})
export class TooEarlyError extends HttpError {}

/** 426 Upgrade Required: the caller must switch to another protocol. */
@ErrorDef({
  status: 426,
  message: 'Upgrade Required',
  fqn: 'leyyo.core.UpgradeRequiredError',
})
export class UpgradeRequiredError extends HttpError {}

/** 428 Precondition Required: the target needs a conditional request. */
@ErrorDef({
  status: 428,
  message: 'Precondition Required',
  fqn: 'leyyo.core.PreconditionRequiredError',
})
export class PreconditionRequiredError extends HttpError {}

/** 429 Too Many Requests: the caller sent too many requests in a given time. */
@ErrorDef({
  status: 429,
  message: 'Too Many Requests',
  fqn: 'leyyo.core.TooManyRequestsError',
})
export class TooManyRequestsError extends HttpError {}

/** 431 Request Header Fields Too Large: the request headers are larger than allowed. */
@ErrorDef({
  status: 431,
  message: 'Request Header Fields Too Large',
  fqn: 'leyyo.core.RequestHeaderFieldsTooLargeError',
})
export class RequestHeaderFieldsTooLargeError extends HttpError {}

/** 451 Unavailable For Legal Reasons: the target cannot be served for legal reasons. */
@ErrorDef({
  status: 451,
  message: 'Unavailable For Legal Reasons',
  fqn: 'leyyo.core.UnavailableForLegalReasonsError',
})
export class UnavailableForLegalReasonsError extends HttpError {}

/** 500 Internal Server Error: an unexpected failure on the server. */
@ErrorDef({
  status: 500,
  message: 'Internal Server Error',
  fqn: 'leyyo.core.InternalServerError',
})
export class InternalServerError extends HttpError {}

/** 501 Not Implemented: the server does not support the action. */
@ErrorDef({
  status: 501,
  message: 'Not Implemented',
  fqn: 'leyyo.core.NotImplementedError',
})
export class NotImplementedError extends HttpError {}

/** 502 Bad Gateway: an upstream server gave an invalid answer. */
@ErrorDef({
  status: 502,
  message: 'Bad Gateway',
  fqn: 'leyyo.core.BadGatewayError',
  group: 'connection',
})
export class BadGatewayError extends HttpError {}

/** 503 Service Unavailable: the service cannot answer now (overload, maintenance, a dependency down). */
@ErrorDef({
  status: 503,
  message: 'Service Unavailable',
  fqn: 'leyyo.core.ServiceUnavailableError',
  group: 'connection',
})
export class ServiceUnavailableError extends HttpError {}

/** 504 Gateway Timeout: an upstream server did not answer in time. */
@ErrorDef({
  status: 504,
  message: 'Gateway Timeout',
  fqn: 'leyyo.core.GatewayTimeoutError',
  group: 'connection',
})
export class GatewayTimeoutError extends HttpError {}

/** 505 HTTP Version Not Supported: the HTTP version of the request is not supported. */
@ErrorDef({
  status: 505,
  message: 'HTTP Version Not Supported',
  fqn: 'leyyo.core.HttpVersionNotSupportedError',
})
export class HttpVersionNotSupportedError extends HttpError {}

/** 506 Variant Also Negotiates: content negotiation of the server is misconfigured. */
@ErrorDef({
  status: 506,
  message: 'Variant Also Negotiates',
  fqn: 'leyyo.core.VariantAlsoNegotiatesError',
})
export class VariantAlsoNegotiatesError extends HttpError {}

/** 507 Insufficient Storage: the server cannot store what the action needs. */
@ErrorDef({
  status: 507,
  message: 'Insufficient Storage',
  fqn: 'leyyo.core.InsufficientStorageError',
})
export class InsufficientStorageError extends HttpError {}

/** 508 Loop Detected: the server found an infinite loop while working on the request. */
@ErrorDef({
  status: 508,
  message: 'Loop Detected',
  fqn: 'leyyo.core.LoopDetectedError',
})
export class LoopDetectedError extends HttpError {}

/** 510 Not Extended: the request needs an extension the server does not have. */
@ErrorDef({
  status: 510,
  message: 'Not Extended',
  fqn: 'leyyo.core.NotExtendedError',
})
export class NotExtendedError extends HttpError {}

/** 511 Network Authentication Required: the caller must authenticate to the network. */
@ErrorDef({
  status: 511,
  message: 'Network Authentication Required',
  fqn: 'leyyo.core.NetworkAuthenticationRequiredError',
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
