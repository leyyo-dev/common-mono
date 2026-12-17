/** Media types of HTTP messages. */
export interface HttpMediaType {
  /**
   * The media type of a `Content-Type` value without its parameters, in lower case:
   * `'Application/JSON-Patch+JSON; charset=utf-8'` is `'application/json-patch+json'`;
   * `undefined` for a missing or empty value. It names the media type of a call's input
   * (`ctx.inputMediaType` of `@leyyo/core`), which picks the type of an `@InputFor`.
   * @see RFC 9110 8.3.1
   */
  baseOf(value: string | undefined): string | undefined;
}

class HttpMediaTypeImpl implements HttpMediaType {
  baseOf(value: string | undefined): string | undefined {
    if (value === undefined) {
      return undefined;
    }
    const at = value.indexOf(';');
    const base = (at < 0 ? value : value.slice(0, at)).trim().toLowerCase();
    return base === '' ? undefined : base;
  }
}

/** Media types of HTTP messages: `httpMediaType.baseOf(request.headers['content-type'])`. */
export const httpMediaType: HttpMediaType = new HttpMediaTypeImpl();
