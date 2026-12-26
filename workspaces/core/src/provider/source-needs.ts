import { DeveloperError } from '../errors/base.error.ts';

/** A source an application needs and no attach gave: `sqls.needs('orders')`. */
export interface MissingSource {
  /** The name it is needed by. */
  readonly name: string;
  /** The line that needs it, when the stack tells it. */
  readonly where: string | undefined;
  /** The `not-found` error of its pool, which knows the area and how to attach one. */
  readonly error: DeveloperError;
}

/**
 * The sources an application says it needs (`needs(name)` of a data-source pool), checked at the
 * start once everything is attached.
 */
export interface SourceNeeds {
  /** Adds a pool, once; `missing` gives what it needs and does not hold. */
  add(missing: () => readonly MissingSource[]): void;
  /**
   * Fails when a needed source is not attached; one error names all of them.
   * @throws {DeveloperError} `leyyo.core.data-source.needed`.
   */
  check(): void;
}

class SourceNeedsImpl implements SourceNeeds {
  private readonly _pools = new Set<() => readonly MissingSource[]>();

  add(missing: () => readonly MissingSource[]): void {
    this._pools.add(missing);
  }

  check(): void {
    const missing = [...this._pools].flatMap((pool) => pool());
    const first = missing[0];
    if (first === undefined) {
      return;
    }
    const sources = missing.map((m) => ({
      area: this._areaOf(m.error),
      name: m.name,
      ...(m.where === undefined ? {} : { where: m.where }),
    }));
    const fixes = missing.map((m) => m.error.params['fix']).filter((f) => typeof f === 'string');
    throw new DeveloperError(
      'leyyo.core.data-source.needed',
      `The application needs sources that are not attached: ${sources
        .map((s) => `${s.area} "${s.name}"`)
        .join(', ')}`,
      {
        sources,
        ...(first.where === undefined ? {} : { where: first.where }),
        hint: 'The application names the sources it needs with needs(...) of their pools and leaves the choice of the technology to its attach; these were not in their pools once everything was attached.',
        fix: [
          'Add each of them in process() of src/leyyo/attach.ts, with its name.',
          ...fixes,
        ].join('\n'),
      },
    );
  }

  /** The area of a pool, from the key of its error: `leyyo.sql.not-found` -> `sql`. */
  private _areaOf(error: DeveloperError): string {
    return error.code.split('.').at(-2) ?? error.code;
  }
}

/** The sources the application needs: the pools add themselves, the lifecycle checks. */
export const sourceNeeds: SourceNeeds = new SourceNeedsImpl();
