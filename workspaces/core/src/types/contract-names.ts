import { DeveloperError, setUnnamedErrorReporter } from '../errors/base.error.ts';
import { DeveloperWarning } from '../errors/developer-warning.ts';
import type { WarningTarget } from '../log/suppress.ts';
import { getFqn, peekFqn } from '../registry/fqn.ts';
import type { AnyClass } from '../registry/registry.ts';
import { testResets } from '../registry/test-resets.ts';
import { derivedNames, type DerivationContext, type DerivedName } from './derived-name.ts';
import { formatType, refType, type RefNode, type TypeNode } from './node.ts';
import { classNode, unnamedClassOf } from './type-registry.ts';

/** Who claims a name in a contract. */
export interface ContractOwner {
  /**
   * The identity of the type: two claims with one key are one type, seen twice (no clash).
   * `contractNames.keyOf(node)` for a type expression.
   */
  readonly key: string;
  /** How an error names it: `contractNames.labelOf(node)`. */
  readonly label: string;
  /** Where the contract met it (`OrderDto.lines`), when known. */
  readonly from?: string;
}

/** The names of one contract (one OpenAPI document, one GraphQL schema): one type per name. */
export interface ContractNameScope {
  /** What the contract is, for errors: `OpenAPI`, `GraphQL schema`. */
  readonly contract: string;
  /**
   * Takes `name` for `owner` and returns it. The same owner again keeps it.
   * @param name The name in the contract.
   * @param owner The type that takes it.
   * @param fix The `fix` of the error, when the contract has its own way to rename (GraphQL).
   * @throws {DeveloperError} `leyyo.core.contract.name-clash` when another type has the name.
   */
  claim(name: string, owner: ContractOwner, fix?: string): string;
  /** Whether a type has the name already. */
  isTaken(name: string): boolean;
}

/**
 * Names classes in contracts (the OpenAPI, AsyncAPI and GraphQL documents, schemas, errors on the
 * wire), the same on every run: a class by its FQN; a class the framework makes by the name
 * derived from its source (`derive`); a developer's class without an FQN by its class name, with
 * the developer warning `leyyo.core.fqn.missing` once per class. A contract never numbers a name:
 * two types with one name are the developer error `leyyo.core.contract.name-clash` of its scope.
 */
export interface ContractNames {
  /**
   * The name of a class in contracts: its FQN, else its derived name, else its class name (with
   * the warning `leyyo.core.fqn.missing`). Reads the FQN with `getFqn`: a class named here
   * without one cannot get one later (`leyyo.core.fqn.read-before-set`).
   */
  nameOf(cls: AnyClass): string;
  /**
   * The name of a named type node in contracts: the class it names (`nameOf`), or its name as
   * it is (an FQN, a built-in, an enum).
   */
  nameOfNode(node: RefNode): string;
  /**
   * The identity of a type expression in contracts: its classes by FQN, by derivation or by
   * themselves, so two classes of one name never share a key, and two classes of one derivation
   * do. Never shown; for `ContractOwner.key`.
   */
  keyOf(node: TypeNode): string;
  /** The identity of a class in contracts (`keyOf` of its node). */
  keyOfClass(cls: AnyClass): string;
  /**
   * How an error names a type expression: FQNs as they are, a derived class with what made it,
   * a class without an FQN marked as such.
   */
  labelOf(node: TypeNode): string;
  /**
   * How a message or a param that can leave the process (a 422, a log) names a type expression,
   * or a type's name as type nodes carry it: FQNs as they are, a derived class by its derived
   * name, a class without an FQN by its class name (with the warning `leyyo.core.fqn.missing`);
   * never the type registry's own key (`OrderDto$3`). Reads FQNs without fixing them (`peekFqn`).
   */
  textOf(type: TypeNode | string): string;
  /**
   * Declares how a class the framework makes is named in contracts, from its source:
   * `contractNames.derive(View, { name: (c) => \`${c.nameOf(entity)}View\`, origin: ... })`.
   * Its FQN, if it gets one, still wins.
   */
  derive(cls: AnyClass, derived: DerivedName): void;
  /** A new scope for one contract: `contractNames.scope('OpenAPI')`. */
  scope(contract: string): ContractNameScope;
  /**
   * Calls `listener` with the warnings `leyyo.core.fqn.missing`; `developerWarnings` of
   * `@leyyo/core` registers itself here when it loads, so this module never imports the log (an
   * import cycle: the type walk names types through it). A warning found before a listener is
   * registered waits and is handed to the first one. A later call replaces the listener.
   */
  onWarning(listener: (warning: DeveloperWarning, target: WarningTarget) => void): void;
  /** Forgets which classes were warned about. Only for tests. */
  $testReset(): void;
}

class ContractNameScopeImpl implements ContractNameScope {
  private readonly _owners = new Map<string, ContractOwner>();

  constructor(readonly contract: string) {}

  claim(name: string, owner: ContractOwner, fix?: string): string {
    const current = this._owners.get(name);
    if (current === undefined) {
      this._owners.set(name, owner);
      return name;
    }
    if (current.key === owner.key) {
      return name;
    }
    const show = (o: ContractOwner): string =>
      o.from === undefined ? o.label : `${o.label} (at ${o.from})`;
    throw new DeveloperError(
      'leyyo.core.contract.name-clash',
      `${this.contract}: "${name}" names two types, ${show(current)} and ${show(owner)}`,
      {
        contract: this.contract,
        name,
        first: show(current),
        second: show(owner),
        hint: 'A contract refers to a type by its name, so one name stands for one type; a number added to the second would change with the load order and hide the clash.',
        fix:
          fix ??
          `Give each class an FQN from the namespace of its own project, so their names differ:\n@Fqn(FQN)\nclass ...\nor rename one of them; a class the framework makes is named after its source (the entity, the base of a mapped type).`,
      },
    );
  }

  isTaken(name: string): boolean {
    return this._owners.has(name);
  }
}

class ContractNamesImpl implements ContractNames {
  private _warned = new WeakSet<AnyClass>();
  private _onWarning: ((warning: DeveloperWarning, target: WarningTarget) => void) | undefined;
  /** Warnings found before a listener was registered. */
  private _pendingWarnings: [DeveloperWarning, WarningTarget][] = [];
  private readonly _ctx: DerivationContext = {
    nameOf: (cls) => this.nameOf(cls),
    keyOf: (cls) => this.keyOfClass(cls),
  };

  nameOf(cls: AnyClass): string {
    const fqn = getFqn(cls);
    if (fqn !== undefined) {
      return fqn;
    }
    const derived = derivedNames.find(cls);
    if (derived !== undefined) {
      return derived.name(this._ctx);
    }
    const name = cls.name === '' ? 'Anonymous' : cls.name;
    this._warn(cls, name);
    return name;
  }

  nameOfNode(node: RefNode): string {
    const cls = unnamedClassOf(node.name);
    return cls === undefined ? node.name : this.nameOf(cls);
  }

  keyOf(node: TypeNode): string {
    return formatType(this._map(node, (ref) => this._refKey(ref)));
  }

  keyOfClass(cls: AnyClass): string {
    return this._refKey(classNode(cls));
  }

  labelOf(node: TypeNode): string {
    return formatType(this._map(node, (ref) => this._refLabel(ref)));
  }

  textOf(type: TypeNode | string): string {
    if (typeof type === 'string') {
      return unnamedClassOf(type) === undefined ? type : this._refText(refType(type));
    }
    return formatType(this._map(type, (ref) => this._refText(ref)));
  }

  derive(cls: AnyClass, derived: DerivedName): void {
    derivedNames.set(cls, derived);
  }

  scope(contract: string): ContractNameScope {
    return new ContractNameScopeImpl(contract);
  }

  onWarning(listener: (warning: DeveloperWarning, target: WarningTarget) => void): void {
    this._onWarning = listener;
    const pending = this._pendingWarnings;
    this._pendingWarnings = [];
    for (const [warning, target] of pending) {
      listener(warning, target);
    }
  }

  $testReset(): void {
    // A WeakSet has no clear(); a new one forgets every class.
    this._warned = new WeakSet();
  }

  /** The key of a named type: its FQN, `~` and its derivation's key, or its registry name. */
  private _refKey(ref: RefNode): string {
    const cls = unnamedClassOf(ref.name);
    if (cls === undefined) {
      return ref.name;
    }
    // An identity, not a name: reading it must not keep the class from getting its FQN.
    const fqn = peekFqn(cls);
    if (fqn !== undefined) {
      return fqn;
    }
    const derived = derivedNames.find(cls);
    if (derived !== undefined) {
      return `~${(derived.key ?? derived.name)(this._ctx)}`;
    }
    return ref.name;
  }

  private _refLabel(ref: RefNode): string {
    const cls = unnamedClassOf(ref.name);
    if (cls === undefined) {
      return ref.name;
    }
    const fqn = peekFqn(cls);
    if (fqn !== undefined) {
      return fqn;
    }
    const derived = derivedNames.find(cls);
    if (derived !== undefined) {
      return `${derived.name(this._ctx)} (${derived.origin(this._ctx)})`;
    }
    return `${cls.name === '' ? 'Anonymous' : cls.name} (a class without an FQN)`;
  }

  private _refText(ref: RefNode): string {
    const cls = unnamedClassOf(ref.name);
    if (cls === undefined) {
      return ref.name;
    }
    const fqn = peekFqn(cls);
    if (fqn !== undefined) {
      return fqn;
    }
    const derived = derivedNames.find(cls);
    if (derived !== undefined) {
      return derived.name(this._ctx);
    }
    const name = cls.name === '' ? 'Anonymous' : cls.name;
    this._warn(cls, name);
    return name;
  }

  /** The node with its named types renamed by `name`; arguments too. */
  private _map(node: TypeNode, name: (ref: RefNode) => string): TypeNode {
    switch (node.kind) {
      case 'ref':
        return refType(name(node), ...node.args.map((a) => this._map(a, name)));
      case 'array':
        return { kind: 'array', item: this._map(node.item, name) };
      case 'tuple':
      case 'union':
      case 'intersection':
        return { kind: node.kind, items: node.items.map((i) => this._map(i, name)) };
      case 'literal':
        return node;
    }
  }

  private _warn(cls: AnyClass, name: string): void {
    if (this._warned.has(cls)) {
      return;
    }
    this._warned.add(cls);
    const warning = new DeveloperWarning(
      'leyyo.core.fqn.missing',
      `${name} reaches a contract (an API document, a schema or the wire) without an FQN, so it is named ${name} there`,
      {
        class: name,
        hint: 'A contract names a class by its FQN: the same on every run and different for two packages; a bare class name may clash with a class of another package and changes when the class is renamed.',
        fix: `Give the class an FQN from the namespace of its project (FQN of src/namespace.ts):\n@Fqn(FQN)\nclass ${name} { ... }`,
      },
    );
    if (this._onWarning === undefined) {
      this._pendingWarnings.push([warning, { cls }]);
    } else {
      this._onWarning(warning, { cls });
    }
  }
}

/**
 * Names classes in contracts the same on every run, warns once about a class without an FQN, and
 * refuses two types with one name in a contract.
 */
export const contractNames: ContractNames = new ContractNamesImpl();

// An error sent over the wire is named in a contract too (`toPublicJSON`).
setUnnamedErrorReporter((cls) => {
  contractNames.nameOf(cls);
});

testResets.register('leyyo.core.contract-names', () => {
  contractNames.$testReset();
});
