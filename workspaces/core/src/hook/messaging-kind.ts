import { defineLiteral } from '../types/type-registry.ts';

// samet-define:literal
const ITEMS = ['declared', 'observed', 'assigned'] as const;
/**
 * Why an endpoint is reported: declared in code (a subscribe), observed in use (its first
 * message), or assigned by its driver (a Kafka rebalance).
 */
export type MessagingKind = (typeof ITEMS)[number];
/** Every kind of an endpoint report. */
export const MessagingKindItems: readonly [MessagingKind, ...MessagingKind[]] = ITEMS;

defineLiteral([...MessagingKindItems], 'leyyo.core.MessagingKind');
