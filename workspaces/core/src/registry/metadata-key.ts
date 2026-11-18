import { DeveloperError } from '../errors/base.error.ts';

/** Where the polyfill keeps the symbol it found or set. */
const RECORDED: unique symbol = Symbol.for('leyyo.core.metadata-key');

/**
 * Checks that the decorators' metadata lives under one symbol: the `Symbol.metadata` the
 * polyfill of the core found or set when it loaded. The polyfill must load before any class with
 * decorators (`@leyyo/core` imported first), and no library may replace `Symbol.metadata`
 * afterwards; either would leave the metadata where the core never reads it, silently.
 */
export interface MetadataKey {
  /**
   * Checks the symbol, and with a decorator's `metadata` that the class got one.
   * @throws {DeveloperError} `leyyo.core.decorator.no-metadata` for a class decorated before the
   * polyfill loaded; `leyyo.core.decorator.metadata-replaced` when `Symbol.metadata` is no longer
   * the symbol the polyfill kept.
   */
  check(decorator?: string, metadata?: object | null): void;
}

class MetadataKeyImpl implements MetadataKey {
  check(decorator?: string, metadata?: object | null): void {
    const recorded = (globalThis as Record<symbol, unknown>)[RECORDED];
    const current = (Symbol as { metadata?: symbol }).metadata;
    if (current !== recorded) {
      throw new DeveloperError(
        'leyyo.core.decorator.metadata-replaced',
        'Symbol.metadata was replaced after @leyyo/core set it',
        {
          ...(decorator === undefined ? {} : { decorator }),
          hint: 'The metadata of classes decorated before the change sits under the old symbol, where nothing reads it any more.',
          fix: 'Find the library that assigns Symbol.metadata and load it before @leyyo/core, or keep it from assigning it (`??=` keeps the one in use).',
        },
      );
    }
    if (decorator !== undefined && (metadata === undefined || metadata === null)) {
      throw new DeveloperError(
        'leyyo.core.decorator.no-metadata',
        `@${decorator} got no metadata: its class was decorated before @leyyo/core loaded`,
        {
          decorator,
          hint: 'The polyfill of Symbol.metadata runs when @leyyo/core is imported; a class decorated before it has nowhere to keep its decorators.',
          fix: 'Import @leyyo/core first in the entry module (before any module with decorated classes).',
        },
      );
    }
  }
}

/** The check of the symbol the decorators keep their metadata under. */
export const metadataKey: MetadataKey = new MetadataKeyImpl();
