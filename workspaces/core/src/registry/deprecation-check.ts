import { DeveloperError } from '../errors/base.error.ts';
import type { DeprecatedOptions } from './deprecation-marks.ts';

/** A version as a deprecation takes it: `major.minor` or `major.minor.patch`. */
const VERSION = /^\d+\.\d+(\.\d+)?$/;

/** The address of `details`: an `https:` URL or a path, with nothing a `Link` header breaks on. */
const DETAILS = /^(https:\/\/|\/)[^\s<>"]*$/;

/** A date as a deprecation takes it: `YYYY-MM-DD`. */
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * The checks of a deprecation, the same wherever one is given: `@Deprecated`, a deprecated value
 * of `defineLiteral` / `defineEnum`, a deprecated `@Alias`.
 * @internal
 */
export interface DeprecationCheck {
  /**
   * Refuses options that cannot be compared or shown.
   * @param options The deprecation to check.
   * @param of What gives them, for the message: `@Deprecated`, `@Alias`, `The deprecation of
   * 'legacy-hold' in leyyo.sales.OrderStatus`.
   * @throws {DeveloperError} `leyyo.core.deprecated.invalid-version`,
   * `leyyo.core.deprecated.removal-not-after`, `leyyo.core.deprecated.invalid-date`,
   * `leyyo.core.deprecated.sunset-not-after`, `leyyo.core.deprecated.empty-use`,
   * `leyyo.core.deprecated.invalid-details`.
   */
  validate(options: DeprecatedOptions, of: string): void;
  /** The epoch milliseconds of a `YYYY-MM-DD` day at 00:00 UTC; `undefined` for no real day. */
  dayOf(date: string): number | undefined;
}

class DeprecationCheckImpl implements DeprecationCheck {
  validate(options: DeprecatedOptions, of: string): void {
    for (const [name, version] of [
      ['since', options.since],
      ['removeIn', options.removeIn],
    ] as const) {
      if (!VERSION.test(version)) {
        throw new DeveloperError(
          'leyyo.core.deprecated.invalid-version',
          `${of} takes ${name} as major.minor or major.minor.patch: ${version}`,
          {
            option: name,
            version,
            hint: 'The versions are compared and shown on the site; a tag or a word cannot be.',
            fix: `Write ${name} as the version of the package: { since: '2.4', removeIn: '3.0' }.`,
          },
        );
      }
    }
    if (!this._isBefore(options.since, options.removeIn)) {
      throw new DeveloperError(
        'leyyo.core.deprecated.removal-not-after',
        `${of} removes in ${options.removeIn}, which is not after ${options.since}`,
        {
          since: options.since,
          removeIn: options.removeIn,
          hint: 'A deprecated object stays at least until the version that removes it, which comes after the one that deprecated it.',
          fix: `Give removeIn a version after ${options.since}, usually the next major.`,
        },
      );
    }
    const days: Partial<Record<'deprecatedAt' | 'sunset', number>> = {};
    for (const name of ['deprecatedAt', 'sunset'] as const) {
      const date = options[name];
      if (date === undefined) {
        continue;
      }
      const day = this.dayOf(date);
      if (day === undefined) {
        throw new DeveloperError(
          'leyyo.core.deprecated.invalid-date',
          `${of} takes ${name} as a day YYYY-MM-DD: ${date}`,
          {
            option: name,
            date,
            hint: 'The day is sent in the Deprecation and Sunset headers of a route; only a real calendar day in the form YYYY-MM-DD can be.',
            fix: `Write ${name} as a day: { since: '2.4', removeIn: '3.0', ${name}: '2026-12-01' }.`,
          },
        );
      }
      days[name] = day;
    }
    if (
      days.deprecatedAt !== undefined &&
      days.sunset !== undefined &&
      days.sunset <= days.deprecatedAt
    ) {
      throw new DeveloperError(
        'leyyo.core.deprecated.sunset-not-after',
        `${of} sunsets on ${String(options.sunset)}, which is not after ${String(options.deprecatedAt)}`,
        {
          deprecatedAt: options.deprecatedAt,
          sunset: options.sunset,
          hint: 'A deprecated object keeps working from the day it was deprecated until its sunset, which comes later.',
          fix: `Give sunset a day after ${String(options.deprecatedAt)}.`,
        },
      );
    }
    if (options.use?.trim() === '') {
      throw new DeveloperError(
        'leyyo.core.deprecated.empty-use',
        `${of} names nothing to use instead`,
        {
          hint: 'use names what replaces it; an empty one tells the reader nothing.',
          fix: "Name the replacement (use: 'OrderService.place'), or leave use out when nothing replaces it.",
        },
      );
    }
    this._checkDetails(options.details, of);
  }

  /** @throws {DeveloperError} `leyyo.core.deprecated.invalid-details` for a bad address. */
  private _checkDetails(details: string | undefined, of: string): void {
    if (details === undefined || DETAILS.test(details)) {
      return;
    }
    throw new DeveloperError(
      'leyyo.core.deprecated.invalid-details',
      `${of} takes details as an https: address or a path: ${details}`,
      {
        details,
        hint: 'details is sent as the target of a Link header with rel="deprecation" (RFC 9745); only an https: address or a path of the service, without spaces, < > or ", can be.',
        fix: "Give the address of the migration guide: { details: 'https://example.com/docs/orders-v1' } or { details: '/docs/orders-v1' }.",
      },
    );
  }

  dayOf(date: string): number | undefined {
    const match = DATE.exec(date);
    if (match === null) {
      return undefined;
    }
    const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const ms = Date.UTC(year, month - 1, day);
    const back = new Date(ms);
    // `Date.UTC` rolls 2026-02-30 over into March: a day that is not on the calendar comes back changed.
    return back.getUTCFullYear() === year &&
      back.getUTCMonth() === month - 1 &&
      back.getUTCDate() === day
      ? ms
      : undefined;
  }

  /** Whether version `a` comes before `b`. */
  private _isBefore(a: string, b: string): boolean {
    const left = this._partsOf(a);
    const right = this._partsOf(b);
    for (let index = 0; index < 3; index += 1) {
      const diff = (left[index] ?? 0) - (right[index] ?? 0);
      if (diff !== 0) {
        return diff < 0;
      }
    }
    return false;
  }

  /** The parts of a version, as numbers; a missing patch is 0. */
  private _partsOf(version: string): readonly number[] {
    const parts = version.split('.').map(Number);
    return parts.length === 2 ? [...parts, 0] : parts;
  }
}

/**
 * The checks of a deprecation's options.
 * @internal
 */
export const deprecationCheck: DeprecationCheck = new DeprecationCheckImpl();
