/**
 * The shapes Leyyo sends on the wire, as types only: a browser or another runtime imports them
 * (`import type { ErrorResponse } from '@leyyo/core/wire'`) without loading core, which runs on
 * Node.js. Nothing here imports Node.js or core's code (doc-208).
 */
export type { ErrorItem, ErrorParams, ErrorResponse, PublicError } from './errors/types.ts';
