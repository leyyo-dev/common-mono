import { isMainThread, workerData } from 'node:worker_threads';
import type { ConfigHandover } from '../config/engine.ts';

/** The key of leyyo's data in `workerData`: a worker that carries it is an isolated worker. */
export const ISOLATED_MARKER = 'leyyo.core.isolated';

/** A class of an isolated run: its FQN and the URL of the module that defines it. */
export interface IsolatedTarget {
  /** The FQN of the class. */
  readonly fqn: string;
  /** The absolute URL of its module (`new URL('./x.ts', import.meta.url).href`). */
  readonly url: string;
}

/**
 * What the main thread hands an isolated worker when it starts it: the config, the class and the
 * one call it runs. Plain data, cloned into the worker.
 * @internal
 */
export interface IsolatedWorkerData {
  readonly config: ConfigHandover;
  readonly target: IsolatedTarget;
  /** The call, encoded by `isolatedCodec`. */
  readonly call: unknown;
  /**
   * What the areas of the main thread hand their side in the worker, by name
   * (`isolated.$leyyo.defineHandover`); plain data.
   */
  readonly handovers?: Readonly<Record<string, unknown>>;
}

/**
 * Whether this thread is an isolated worker started by leyyo (`isolated.run`): not the main
 * thread, with leyyo's marker in `workerData`. A worker started by other code is not one; its
 * config reads the environment and the files as the main thread does.
 * @internal
 */
export interface IsolatedWorkerMode {
  /** Whether this thread is an isolated worker. */
  readonly isActive: boolean;
  /** The data the main thread handed over; `undefined` outside an isolated worker. */
  readonly data: IsolatedWorkerData | undefined;
}

class IsolatedWorkerModeImpl implements IsolatedWorkerMode {
  readonly data: IsolatedWorkerData | undefined;

  constructor() {
    const given: unknown =
      isMainThread || typeof workerData !== 'object' || workerData === null
        ? undefined
        : (workerData as Record<string, unknown>)[ISOLATED_MARKER];
    this.data =
      typeof given === 'object' && given !== null ? (given as IsolatedWorkerData) : undefined;
  }

  get isActive(): boolean {
    return this.data !== undefined;
  }
}

/**
 * The mode of this thread.
 * @internal
 */
export const isolatedWorkerMode: IsolatedWorkerMode = new IsolatedWorkerModeImpl();
