import { defineLiteral } from '../types/type-registry.ts';

// samet-define:literal
const ITEMS = ['declared', 'observed', 'assigned', 'paused', 'resumed'] as const;
/**
 * Why an endpoint is reported: declared in code (a subscribe), observed in use (its first
 * message), assigned by its driver (a Kafka rebalance), or paused and resumed by a command of
 * the hub.
 */
export type MessagingKind = (typeof ITEMS)[number];
/** Every kind of an endpoint report. */
export const MessagingKindItems: readonly [MessagingKind, ...MessagingKind[]] = ITEMS;

defineLiteral([...MessagingKindItems], 'leyyo.core.MessagingKind');
