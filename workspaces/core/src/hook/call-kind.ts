import { defineLiteral } from '../types/type-registry.ts';

// samet-define:literal
const ITEMS = ['declared', 'observed'] as const;
/** Why a call endpoint is reported: declared in code (a route, a client), or observed in use. */
export type CallKind = (typeof ITEMS)[number];
/** Every kind of a call endpoint report. */
export const CallKindItems: readonly [CallKind, ...CallKind[]] = ITEMS;

defineLiteral([...CallKindItems], 'leyyo.core.CallKind');
