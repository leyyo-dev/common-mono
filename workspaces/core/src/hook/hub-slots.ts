import { DeveloperError } from '../errors/base.error.ts';
import { attachSignal } from './attach-signal.ts';

/** The key of the default in the map. */
const DEFAULT = '';

/**
 * What the hub attaches once per area, its transports or its topic sources: a default, and one for
 * each area that differs (the config from one server, the texts from another).
 * @internal
 */
export class HubSlots<T> {
  private _values = new Map<string, T>();

  /**
   * @param _kind What is attached, in the error of a second one: `transport`, `topic source`.
   * @param _example The call that attaches one, in the fix of that error.
   */
  constructor(
    private readonly _kind: string,
    private readonly _example: string,
  ) {}

  /** The default, once attached. */
  get default(): T | undefined {
    return this._values.get(DEFAULT);
  }

  /** The one of an area: its own, else the default. */
  of(area: string): T | undefined {
    return this._values.get(area) ?? this._values.get(DEFAULT);
  }

  /**
   * Keeps a value as the default (without `areas`) or for its areas, once each.
   * @throws {DeveloperError} `leyyo.core.hub.attached` for an area (or the default) that has one.
   */
  attach(value: T, areas: readonly string[] | undefined): void {
    const keys = areas === undefined ? [DEFAULT] : [...areas];
    for (const key of keys) {
      if (this._values.has(key)) {
        const which = key === DEFAULT ? 'the default' : `the area ${key}`;
        throw new DeveloperError(
          'leyyo.core.hub.attached',
          `The hub has a ${this._kind} for ${which} already`,
          {
            area: key === DEFAULT ? '(default)' : key,
            hint: `Each area talks over one ${this._kind}, its own or the default; two would leave it unclear which one it uses.`,
            fix: `Attach one ${this._kind} for ${which}, once, in the startup code of the application: ${this._example}.`,
          },
        );
      }
    }
    for (const key of keys) {
      this._values.set(key, value);
    }
    attachSignal.changed();
  }

  /** Forgets every value. */
  clear(): void {
    this._values = new Map();
    attachSignal.changed();
  }
}
