import type { Container } from '../di/container.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { fieldsOf, genericsOf } from '../pipeline/rules.ts';
import { typeRecords } from '../pipeline/type-records.ts';
import { registry, type AnyClass } from '../registry/registry.ts';
import { testResets } from '../registry/test-resets.ts';
import { toNode } from '../types/cast.ts';
import type { TypeNode } from '../types/node.ts';
import { checkTypeName } from '../types/type-registry.ts';
import { endpointOf } from './endpoint.ts';

/** One part of a handler to check: its input or its output, read when the check runs. */
interface HandlerTypePart {
  readonly part: 'input' | 'output';
  readonly node: TypeNode | undefined;
}

/**
 * The start check of the types of the mounted handlers (common-1746, common-1758): every name in a
 * handler's input and output, and in the fields of the DTOs they name (recursively), must be one a
 * loaded module defines. A stale FQN (`@Field('velo.shop.Extra[]')` after a rename) or a DTO whose
 * module is only imported as a type (`import type`) would pass `tsc` and the start, and fail the
 * first call with `leyyo.core.type.unknown`; this check fails the start instead.
 *
 * Only names are resolved, never plans: the plans of a route are still built at its first call
 * (server-533). Each DTO class is walked once per process. Only the handlers compiled for the
 * application are checked (never every DTO: a type of a lazy unit is defined when it loads).
 * @internal
 */
interface HandlerTypes {
  /**
   * Notes a compiled handler; `compileHandler` calls it. Before the start check of its container
   * the handler waits for it; after it (a handler compiled while running, a lazy controller) it is
   * checked at once.
   * @param cls The class of the handler.
   * @param member The method of the handler.
   * @param where `Class.member`.
   * @param container The container whose start checks it.
   * @param parts Reads the input and the output types of the handler.
   * @throws {DeveloperError} `leyyo.core.handler.unknown-type`, `leyyo.core.handler.ambiguous-type`
   * when checked at once.
   */
  note(
    cls: AnyClass,
    member: string,
    where: string,
    container: Container,
    parts: () => readonly HandlerTypePart[],
  ): void;
  /**
   * Checks the handlers of the container noted so far, and every later one at once; the lifecycle
   * calls it at the start, after the ready and verify hooks (the handlers are mounted by then).
   * @throws {DeveloperError} `leyyo.core.handler.unknown-type`, `leyyo.core.handler.ambiguous-type`.
   */
  check(container: Container): void;
  /**
   * Checks the handlers (methods with an endpoint decorator) of classes a unit loaded after the
   * start brings, from their `@Input` / `@Output` and their recorded signatures; the lifecycle
   * runs it in a `catalog.onLoaded` listener, so such a class never serves.
   * @throws {DeveloperError} `leyyo.core.handler.unknown-type`, `leyyo.core.handler.ambiguous-type`.
   */
  checkClasses(classes: readonly AnyClass[]): void;
  /** Forgets the noted handlers, the checked containers, handlers and classes. Only for tests. */
  $testReset(): void;
}

/** A noted handler waiting for the start check. */
interface NotedHandler {
  readonly cls: AnyClass;
  readonly member: string;
  readonly where: string;
  readonly parts: () => readonly HandlerTypePart[];
}

/** Where a name was met: the handler, the part, and the DTO field on the way. */
interface TypeSite {
  readonly where: string;
  readonly part: 'input' | 'output';
  /** `Class.field` of the DTO field that names the type; `undefined` for the handler's own type. */
  readonly field: string | undefined;
  /** The type parameters of the DTO whose fields are walked (`T` of `Page<T>`). */
  readonly params: ReadonlySet<string>;
}

const NO_PARAMS: ReadonlySet<string> = new Set();
/** A recorded type that means no value. */
const NO_VALUE: ReadonlySet<string> = new Set(['void', 'undefined']);
/** The wrappers of a stream whose first type argument is one item. */
const STREAMS: ReadonlySet<string> = new Set([
  'AsyncIterable',
  'AsyncIterableIterator',
  'AsyncGenerator',
]);

class HandlerTypesImpl implements HandlerTypes {
  private _pending = new WeakMap<Container, NotedHandler[]>();
  private _checkedContainers = new WeakSet<Container>();
  /** The members checked per class, so a handler is walked once. */
  private _checkedHandlers = new WeakMap<AnyClass, Set<string>>();
  /** The DTO classes whose fields were walked (or are being walked: a cycle stops here). */
  private _checkedClasses = new WeakSet<AnyClass>();

  note(
    cls: AnyClass,
    member: string,
    where: string,
    container: Container,
    parts: () => readonly HandlerTypePart[],
  ): void {
    const noted = { cls, member, where, parts };
    if (this._checkedContainers.has(container)) {
      this._checkHandler(noted);
      return;
    }
    const pending = this._pending.get(container);
    if (pending === undefined) {
      this._pending.set(container, [noted]);
    } else {
      pending.push(noted);
    }
  }

  check(container: Container): void {
    this._checkedContainers.add(container);
    const pending = this._pending.get(container) ?? [];
    this._pending.delete(container);
    for (const noted of pending) {
      this._checkHandler(noted);
    }
  }

  checkClasses(classes: readonly AnyClass[]): void {
    for (const cls of classes) {
      const members = new Set(
        registry
          .decoratorsOf(cls)
          .flatMap((e) =>
            e.def.category === 'endpoint' && e.member !== undefined ? [e.member] : [],
          ),
      );
      for (const member of members) {
        this._checkHandler({
          cls,
          member,
          where: `${cls.name}.${member}`,
          parts: () => this._partsOf(cls, member),
        });
      }
    }
  }

  $testReset(): void {
    this._pending = new WeakMap();
    this._checkedContainers = new WeakSet();
    this._checkedHandlers = new WeakMap();
    this._checkedClasses = new WeakSet();
  }

  /** Walks the input and the output of one handler, once. */
  private _checkHandler(noted: NotedHandler): void {
    let members = this._checkedHandlers.get(noted.cls);
    if (members?.has(noted.member) === true) {
      return;
    }
    for (const { part, node } of noted.parts()) {
      if (node !== undefined) {
        this._walk(this._itemOf(node), {
          where: noted.where,
          part,
          field: undefined,
          params: NO_PARAMS,
        });
      }
    }
    if (members === undefined) {
      members = new Set();
      this._checkedHandlers.set(noted.cls, members);
    }
    members.add(noted.member);
  }

  /**
   * The types of a handler not compiled yet: its `@Input` / `@Output`, else its record, and the
   * types of its `@InputFor`.
   */
  private _partsOf(cls: AnyClass, member: string): readonly HandlerTypePart[] {
    const { input, output, inputsFor } = endpointOf(cls, member);
    const signature =
      input !== undefined && output !== undefined
        ? undefined
        : typeRecords.signatureOf(cls, member);
    const recorded = (expression: string | undefined): TypeNode | undefined =>
      expression === undefined || NO_VALUE.has(expression) ? undefined : toNode(expression);
    return [
      {
        part: 'input',
        node: input === undefined ? recorded(signature?.input) : toNode(input.type),
      },
      ...[...inputsFor.values()].map((given) => ({
        part: 'input' as const,
        node: toNode(given.type),
      })),
      {
        part: 'output',
        node: output === undefined ? recorded(signature?.output) : toNode(output.type),
      },
    ];
  }

  /** The item `T` of a stream type (`AsyncIterable<T>`), any other type as it is. */
  private _itemOf(node: TypeNode): TypeNode {
    const [first] = node.kind === 'ref' && STREAMS.has(node.name) ? node.args : [];
    return first ?? node;
  }

  /** Resolves every name of a type node, and walks the fields of the classes it names. */
  private _walk(node: TypeNode, site: TypeSite): void {
    switch (node.kind) {
      case 'literal':
        return;
      case 'array':
        this._walk(node.item, site);
        return;
      case 'tuple':
      case 'union':
      case 'intersection':
        for (const item of node.items) {
          this._walk(item, site);
        }
        return;
      case 'ref': {
        for (const arg of node.args) {
          this._walk(arg, site);
        }
        if (node.args.length === 0 && site.params.has(node.name)) {
          // A type parameter of the DTO (`T` of `Page<T>`): each use gives its type.
          return;
        }
        let cls: AnyClass | undefined;
        try {
          cls = checkTypeName(node.name);
        } catch (e) {
          throw this._unresolved(e, node.name, site);
        }
        if (cls !== undefined) {
          this._walkClass(cls, site);
        }
      }
    }
  }

  /** Walks the fields of a DTO class once per process. */
  private _walkClass(cls: AnyClass, site: TypeSite): void {
    if (this._checkedClasses.has(cls)) {
      return;
    }
    this._checkedClasses.add(cls);
    try {
      const fields = fieldsOf(cls);
      if (fields.length === 0) {
        return;
      }
      const { params, bound } = genericsOf(cls);
      const own = new Set([...params, ...bound.keys()]);
      for (const field of fields) {
        this._walk(field.node, {
          where: site.where,
          part: site.part,
          field: `${cls.name}.${field.name}`,
          params: own,
        });
      }
    } catch (e) {
      // Checked again by the next handler that names it, so its error is not lost.
      this._checkedClasses.delete(cls);
      throw e;
    }
  }

  /** The error of a name that does not resolve, with the handler and the field that name it. */
  private _unresolved(e: unknown, name: string, site: TypeSite): unknown {
    if (!(e instanceof DeveloperError)) {
      return e;
    }
    const at = site.field === undefined ? `its ${site.part}` : `the field ${site.field}`;
    const params = {
      handler: site.where,
      part: site.part,
      ...(site.field === undefined ? {} : { field: site.field }),
      type: name,
      cause: e,
    };
    if (e.code === 'leyyo.core.type.ambiguous') {
      return new DeveloperError(
        'leyyo.core.handler.ambiguous-type',
        `${site.where} names an ambiguous type "${name}" in ${at}`,
        {
          ...params,
          candidates: e.params['candidates'],
          hint: 'A short type name works only while one registered type ends with it; the start resolves every type of a mounted handler, so the first call cannot fail on it.',
          fix: `Write the full FQN instead of ${name} in ${at} of ${site.where}.`,
        },
      );
    }
    if (e.code !== 'leyyo.core.type.unknown') {
      return e;
    }
    const near = e.params['near'];
    const nearText = Array.isArray(near) ? ` Near names registered now: ${near.join(', ')}.` : '';
    return new DeveloperError(
      'leyyo.core.handler.unknown-type',
      `${site.where} names a type no loaded module defines: "${name}" in ${at}`,
      {
        ...params,
        hint: 'The start resolves every type name of a mounted handler and of the DTO fields inside it, so a stale FQN or a DTO whose module is only imported as a type fails here instead of the first call (a 500 leyyo.core.type.unknown).',
        fix: `Import the module that defines ${name} as a value (import { X } from '...', not import type) where ${site.where} is defined, or correct the FQN in ${at} to the one the type has now (a renamed class or namespace); when the name comes from types.json, run leyyo extract again.${nearText}`,
        ...(Array.isArray(near) ? { near } : {}),
      },
    );
  }
}

/**
 * The start check of the mounted handlers' types; `compileHandler` notes them, the lifecycle
 * checks them.
 * @internal
 */
export const handlerTypes: HandlerTypes = new HandlerTypesImpl();

// Back to the start in a test: testResets.$testRun().
testResets.register('leyyo.core.handler-types', () => {
  handlerTypes.$testReset();
});
