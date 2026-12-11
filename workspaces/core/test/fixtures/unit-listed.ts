import { Fqn, Inject, Injectable } from '@leyyo/core';

/** A service the lazily loaded class of the unit takes. */
@Fqn('unit-test.listed.ListedPrices')
@Injectable()
export class ListedPrices {
  /** The price of a bike. */
  of(): number {
    return 450;
  }
}

/** A class of a unit loaded while an application with its own class list runs. */
@Fqn('unit-test.listed.ListedShop')
@Injectable()
export class ListedShop {
  @Inject(ListedPrices)
  accessor prices!: ListedPrices;
}
