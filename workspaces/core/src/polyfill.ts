// Node 26 does not provide Symbol.metadata yet. Decorator code emitted by TypeScript attaches the
// metadata to the class with this symbol; the polyfill must load before any module that uses decorators.
// `Symbol.for` is used so that two loaded copies of the package share the same symbol.
(Symbol as { metadata?: symbol }).metadata ??= Symbol.for('Symbol.metadata');
// The symbol in use now, kept for `metadataKey` of the registry: a library that replaces
// Symbol.metadata later would split the metadata between two symbols without a word.
(globalThis as Record<symbol, unknown>)[Symbol.for('leyyo.core.metadata-key')] ??= (
  Symbol as { metadata?: symbol }
).metadata;

export {};
