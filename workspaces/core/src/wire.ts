/**
 * The shapes Leyyo sends on the wire, for a browser or another runtime that must not load core,
 * which runs on Node.js: the error answer as types (`import type { ErrorResponse } from
 * '@leyyo/core/wire'`), and the language codes as a list too (`LanguageCodeItems`). Nothing here
 * imports Node.js or core's code (doc-208); the build bundles it on its own, for any platform.
 */
export type { ErrorItem, ErrorParams, ErrorResponse, PublicError } from './errors/types.ts';
export { LanguageCodeItems, type LanguageCode } from './asl/language-code.ts';
