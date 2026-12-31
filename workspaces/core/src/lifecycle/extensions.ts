import type { Container } from '../di/container.ts';

/**
 * What a package adds to the start of the application: after the bootstrap hooks it takes what it
 * needs from the container (listeners of its own decorators, ...) and gives back what removes
 * them, which runs after the drain hooks. A package adds it at import; the core has none.
 */
export interface LifecycleExtension {
  /** The FQN of the extension, for logs and for adding it once. */
  readonly name: string;
  /**
   * Whether its `bootstrap` runs before those of the others, whatever the import order: it loads
   * values they may read (the remote config of `@leyyo/app-config`). `false` by default.
   */
  readonly isFirst?: boolean;
  /**
   * Runs at the bootstrap stage, before the container creates its instances, e.g. to load values
   * from a remote source; a throw fails the start. Optional.
   */
  bootstrap?(): Promise<void>;
  /** Attaches the extension to the instances of the container; returns what detaches it. */
  attach(container: Container): () => void;
}

/** The extensions of the lifecycle: those with `isFirst`, then the others. */
export interface LifecycleExtensions {
  /** Adds an extension; one added again by its name replaces it, so a module loaded twice adds it once. */
  add(extension: LifecycleExtension): void;
  /** Those with `isFirst`, then the others, each group in the order they were first added. */
  list(): readonly LifecycleExtension[];
}

class LifecycleExtensionsImpl implements LifecycleExtensions {
  private readonly _extensions = new Map<string, LifecycleExtension>();

  add(extension: LifecycleExtension): void {
    this._extensions.set(extension.name, extension);
  }

  list(): readonly LifecycleExtension[] {
    const all = [...this._extensions.values()];
    return [...all.filter((e) => e.isFirst === true), ...all.filter((e) => e.isFirst !== true)];
  }
}

/** The extensions of the lifecycle of the process. */
export const lifecycleExtensions: LifecycleExtensions = new LifecycleExtensionsImpl();
