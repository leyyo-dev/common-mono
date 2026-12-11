import { DeveloperError } from '../errors/base.error.ts';
import { findByFqn, isValidFqn } from './fqn.ts';

/** A value a URN carries after its FQN: an id, an isolation value, a version. */
export type UrnPart = string | number | bigint | boolean | Date;

/** The FQN and the parts of a URN (`urnTool.parse`); the parts come back as text. */
export interface ParsedUrn {
  /** The FQN the URN names: `velo.shop.Order`. */
  readonly fqn: string;
  /** The parts after it, decoded: `['42']`. */
  readonly parts: readonly string[];
}

/**
 * URNs of leyyo (decided by the user, 2026-12-11): the segments of an FQN joined with `:`, then
 * the parts, with no `urn:` in front: `urnTool.of('velo.shop.Order', 42)` is
 * `velo:shop:Order:42`. A part is percent-encoded (`:` is `%3A`), so an id with a colon never
 * splits; a `Date` is its timestamp in milliseconds, a boolean `1` or `0`, a `bigint` its digits
(decided by the user, 2026-12-11). The FQN ends where the
 * parts start, so reading a URN needs the FQN: `partsOf(urn, fqn)`, or `parse(urn)`, which takes
 * the longest prefix that is a registered FQN. Not the `urn:` form of RFC 8141: a leyyo URN names
 * a record inside the services of one organization, never outside it.
 */
export interface UrnTool {
  /**
   * The URN of `fqn` with `parts`.
   * @throws {DeveloperError} `leyyo.core.urn.invalid-fqn` for an FQN that is not well formed.
   */
  of(fqn: string, ...parts: readonly UrnPart[]): string;
  /**
   * The parts of `urn` when it names `fqn`, decoded; `undefined` when it names another FQN or a
   * part is not valid percent-encoding.
   */
  partsOf(urn: string, fqn: string): readonly string[] | undefined;
  /**
   * The FQN and the parts of `urn`: the longest prefix of its segments that is a registered FQN
   * (`findByFqn`); `undefined` when none is, or a part is not valid percent-encoding.
   */
  parse(urn: string): ParsedUrn | undefined;
}

class UrnToolImpl implements UrnTool {
  of(fqn: string, ...parts: readonly UrnPart[]): string {
    if (!isValidFqn(fqn)) {
      throw new DeveloperError('leyyo.core.urn.invalid-fqn', `Invalid FQN "${fqn}" for a URN`, {
        fqn,
        hint: 'A URN of leyyo is urn: and the segments of an FQN, so the FQN must be well formed (dot-separated identifier segments).',
        fix: "Pass the FQN of the entity or type: urnTool.of('velo.shop.Order', id).",
      });
    }
    return [...fqn.split('.'), ...parts.map((p) => this._encode(p))].join(':');
  }

  partsOf(urn: string, fqn: string): readonly string[] | undefined {
    const segments = urn.split(':');
    const names = fqn.split('.');
    if (segments.length < names.length) {
      return undefined;
    }
    for (let index = 0; index < names.length; index++) {
      if (segments[index] !== names[index]) {
        return undefined;
      }
    }
    return this._decode(segments.slice(names.length));
  }

  parse(urn: string): ParsedUrn | undefined {
    const segments = urn.split(':');
    for (let count = segments.length; count > 0; count--) {
      const fqn = segments.slice(0, count).join('.');
      if (isValidFqn(fqn) && findByFqn(fqn) !== undefined) {
        const parts = this._decode(segments.slice(count));
        return parts === undefined ? undefined : { fqn, parts };
      }
    }
    return undefined;
  }

  /** The parts decoded; `undefined` when one is not valid percent-encoding. */
  private _decode(parts: readonly string[]): string[] | undefined {
    try {
      return parts.map((p) => decodeURIComponent(p));
    } catch {
      return undefined;
    }
  }

  private _encode(part: UrnPart): string {
    const text =
      part instanceof Date
        ? String(part.getTime())
        : typeof part === 'boolean'
          ? part
            ? '1'
            : '0'
          : String(part);
    return encodeURIComponent(text);
  }
}

/** The URNs of leyyo: `urnTool.of(fqn, id)`, `urnTool.partsOf(urn, fqn)`, `urnTool.parse(urn)`. */
export const urnTool: UrnTool = new UrnToolImpl();
