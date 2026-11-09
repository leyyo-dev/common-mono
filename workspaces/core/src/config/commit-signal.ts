/**
 * Tells of every change of the config values (a load, a reload, a change over the air, a reset),
 * for what keeps something built from them, such as the level switches of the logger. Not
 * exported from the package.
 * @internal
 */
export interface ConfigCommits {
  /** Calls the listener after every change of the values; it never stops. */
  on(listener: () => void): void;
  /** Called by the config engine after a change. */
  fire(): void;
}

const LISTENERS_KEY = Symbol.for('leyyo.core.config-commits');

// Kept on globalThis, like the logger, so a module reloaded in a test finds the same listeners.
const listeners: Set<() => void> = ((globalThis as Record<symbol, Set<() => void> | undefined>)[
  LISTENERS_KEY
] ??= new Set());

class ConfigCommitsImpl implements ConfigCommits {
  on(listener: () => void): void {
    listeners.add(listener);
  }

  fire(): void {
    for (const listener of listeners) {
      listener();
    }
  }
}

/** @internal */
export const configCommits: ConfigCommits = new ConfigCommitsImpl();
