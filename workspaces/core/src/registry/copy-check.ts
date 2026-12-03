import type { DeveloperError } from '../errors/base.error.ts';

// A second copy of @leyyo/core fails here, before any of its modules defines a decorator, a type
// or an FQN in the registries the copies share. It has no imports, so it runs first: the guard
// (`src/guard.ts`) imports it first, and the bundle injects it into every module (esbuild
// `inject`), because the bundle runs its shared chunks in an order of its own, where the guard's
// call may come after them. The first copy registered the core under its guard key and left the
// error to throw (`package-guard.ts`).

const global = globalThis as Record<symbol, unknown>;
const duplicateOf = global[Symbol.for('leyyo.core.package-duplicate')] as
  ((packageName: string, moduleUrl?: string) => DeveloperError) | undefined;
if (global[Symbol.for('@leyyo/core/registry')] !== undefined && duplicateOf !== undefined) {
  // The second copy's own address; a runtime without module URLs has none.
  throw duplicateOf('@leyyo/core', (import.meta as { readonly url?: string }).url);
}

export {};
