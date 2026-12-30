// leyyo-define:literal
const ITEMS = ['sign-in', 'sign-out', 'configure'] as const;
/** What a package tells through `auditSignal`: a sign-in, a sign-out, a setting changed from outside. */
export type AuditSignalKind = (typeof ITEMS)[number];
/** What a package tells through `auditSignal`. */
export const AuditSignalKindItems: readonly [AuditSignalKind, ...AuditSignalKind[]] = ITEMS;
