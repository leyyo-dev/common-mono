import type { AnyClass } from '../registry/registry.ts';

/** What a derivation reads of other classes: their names and keys as contracts see them. */
export interface DerivationContext {
  /** The name of a class in contracts (`contractNames.nameOf`), e.g. the base of a mapped type. */
  nameOf(cls: AnyClass): string;
  /** The identity of a class in contracts (`contractNames.keyOfClass`). */
  keyOf(cls: AnyClass): string;
}

/**
 * How a class the framework makes is named in contracts: from its source (an entity, the base of
 * a mapped type), so the name is the same on every run. Read at every naming, never cached.
 */
export interface DerivedName {
  /** The name: `velo.orders.OrderView` for the view of `velo.orders.Order`. */
  readonly name: (ctx: DerivationContext) => string;
  /**
   * The identity of the type: two classes with one key are one type in a contract (two
   * `PartialType(OrderDto)`, the views of two `EntityApi(Order)`). The name by default.
   */
  readonly key?: (ctx: DerivationContext) => string;
  /** What made it, for errors: `PartialType(velo.orders.OrderDto)`. */
  readonly origin: (ctx: DerivationContext) => string;
}

/**
 * The derived names of the classes the framework makes, kept apart from `contractNames` so the
 * makers (the mapped types of the pipeline) need not import the log.
 */
export interface DerivedNames {
  /** Declares how `cls` is named in contracts; a later call replaces it. */
  set(cls: AnyClass, derived: DerivedName): void;
  /** The derivation of `cls`, when the framework made it. */
  find(cls: AnyClass): DerivedName | undefined;
}

class DerivedNamesImpl implements DerivedNames {
  private readonly _byClass = new WeakMap<AnyClass, DerivedName>();

  set(cls: AnyClass, derived: DerivedName): void {
    this._byClass.set(cls, derived);
  }

  find(cls: AnyClass): DerivedName | undefined {
    return this._byClass.get(cls);
  }
}

/** The derived names of the classes the framework makes. */
export const derivedNames: DerivedNames = new DerivedNamesImpl();
