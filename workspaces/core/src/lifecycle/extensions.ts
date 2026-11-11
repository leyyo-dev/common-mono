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
   * Runs at the bootstrap stage, before the container creates its instances, e.g. to load values
   * from a remote source; a throw fails the start. Optional.
   */
  bootstrap?(): Promise<void>;
  /** Attaches the extension to the instances of the container; returns what detaches it. */
  attach(container: Container): () => void;
}

/** The extensions of the lifecycle, in the order they were added. */
export interface LifecycleExtensions {
  /** Adds an extension; one added again by its name replaces it, so a module loaded twice adds it once. */
  add(extension: LifecycleExtension): void;
  /** The extensions, in the order they were first added. */
  list(): readonly LifecycleExtension[];
}

class LifecycleExtensionsImpl implements LifecycleExtensions {
  private readonly _extensions = new Map<string, LifecycleExtension>();

  add(extension: LifecycleExtension): void {
    this._extensions.set(extension.name, extension);
  }

  list(): readonly LifecycleExtension[] {
    return [...this._extensions.values()];
  }
}

/** The extensions of the lifecycle of the process. */
export const lifecycleExtensions: LifecycleExtensions = new LifecycleExtensionsImpl();
