import { defineLiteral } from '../types/type-registry.ts';

// samet-define:literal
const ITEMS = ['server', 'client'] as const;
/** What a call endpoint does: serves calls (a route, a gRPC method) or makes them. */
export type CallRole = (typeof ITEMS)[number];
/** Every call role. */
export const CallRoleItems: readonly [CallRole, ...CallRole[]] = ITEMS;

defineLiteral([...CallRoleItems], 'leyyo.core.CallRole');
