import { Fqn, Injectable, token } from '@leyyo/core';

/** A class of a lazily loaded unit, reached through `lazyEntry`. */
@Fqn('unit-test.lazy.LazyReports')
@Injectable()
export class LazyReports {
  /** The report of a month. */
  monthly(month: string): string {
    return `report of ${month}`;
  }
}

/** A token listed as an entry: not a class, so `lazyEntry` refuses it. */
export const LAZY_VALUE = token<string>('unit-test.lazy.Value');
