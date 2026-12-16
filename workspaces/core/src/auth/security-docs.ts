import type { AnyClass } from '../registry/registry.ts';

/**
 * What the security of the application tells its API documents (security-6): the schemes as
 * OpenAPI Security Scheme Objects and the schemes each handler accepts, so a document never
 * repeats them by hand. `@leyyo/security` gives it; `@leyyo/doc-openapi` reads it.
 */
export interface SecurityDocSource {
  /**
   * The Security Scheme Objects of OpenAPI by scheme name (`{ type: 'apiKey', in: 'header',
   * name: 'Api-Key' }`); a scheme that cannot be described is left out.
   */
  schemes(): Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  /**
   * The names of the schemes a handler accepts, any one of them (`@Authenticate('jwt',
   * 'api-key')` of the method, else of the class, else of the application, the defaults for
   * none); `undefined` when no authentication runs on it.
   */
  schemesOf(cls: AnyClass, member: string): readonly string[] | undefined;
}

/** Where the API documents find the security of the application. */
export interface SecurityDocs {
  /** The source, set by the security package of the application; a second call replaces it. */
  use(source: SecurityDocSource): void;
  /** The source; `undefined` when no security package gave one. */
  readonly source: SecurityDocSource | undefined;
  /** Forgets the source. Only for tests. */
  $testReset(): void;
}

class SecurityDocsImpl implements SecurityDocs {
  private _source: SecurityDocSource | undefined;

  use(source: SecurityDocSource): void {
    this._source = source;
  }

  get source(): SecurityDocSource | undefined {
    return this._source;
  }

  $testReset(): void {
    this._source = undefined;
  }
}

/** The security the API documents describe. */
export const securityDocs: SecurityDocs = new SecurityDocsImpl();
