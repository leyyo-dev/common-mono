import { DeveloperError } from '../errors/base.error.ts';
import { builtin } from '../registry/builtins.ts';
import {
  registry,
  type AnyClass,
  type DecoratorDef,
  type DecoratorEntry,
} from '../registry/registry.ts';
import type { TypeInput } from '../types/cast.ts';

/** Specification of a host decorator (`@Controller`, `@EventHandler`...), for transport packages. */
export interface HostSpec<O> {
  readonly fqn: string;
  /** The one context its endpoints run in, e.g. `http`. */
  readonly context: string;
  readonly validate?: (options: O) => void;
}

/** Specification of an endpoint decorator (`@Get`, `@OnEvent`...), for transport packages. */
export interface EndpointSpec<O> {
  readonly fqn: string;
  /** The context it runs in; its class must carry a host of the same context. */
  readonly context: string;
  /** May be used more than once on a method, e.g. two routes. */
  readonly repeat?: 'once' | 'multiple';
  readonly validate?: (options: O) => void;
}

/**
 * Defines a host decorator: a class that holds endpoints of one context. Host classes are
 * injectable without `@Injectable`.
 */
export function defineHost<O = undefined>(spec: HostSpec<O>): DecoratorDef<O> {
  return registry.define<O>({
    fqn: spec.fqn,
    targets: ['class'],
    category: 'host',
    contexts: [spec.context],
    ...(spec.validate === undefined ? {} : { validate: spec.validate }),
  });
}

/** Defines an endpoint decorator: a method that runs as a handler in its context. */
export function defineEndpoint<O = undefined>(spec: EndpointSpec<O>): DecoratorDef<O> {
  return registry.define<O>({
    fqn: spec.fqn,
    targets: ['method'],
    category: 'endpoint',
    contexts: [spec.context],
    repeat: spec.repeat ?? 'once',
    ...(spec.validate === undefined ? {} : { validate: spec.validate }),
  });
}

/** Options of `@Input` and `@Output`. */
export interface IoOptions {
  readonly type: TypeInput;
}

const inputDef = builtin('leyyo.core.Input', () =>
  registry.define<IoOptions>({ fqn: 'leyyo.core.Input', targets: ['method'], tags: ['io'] }),
);

const outputDef = builtin('leyyo.core.Output', () =>
  registry.define<IoOptions>({ fqn: 'leyyo.core.Output', targets: ['method'], tags: ['io'] }),
);

/**
 * The type of a handler's input: it goes through the input pipeline (pipes, cast, validators)
 * before the handler gets it. Without it, the handler gets the raw input.
 */
export const Input = inputDef.factory((type: TypeInput) => inputDef.decorate({ type }));

/** The type of a handler's result; its response pipes run before it is serialized. */
export const Output = outputDef.factory((type: TypeInput) => outputDef.decorate({ type }));

/** The host entry of a class, if it has one. */
export function hostOf(cls: AnyClass): DecoratorEntry | undefined {
  return registry.decoratorsOf(cls).find((e) => e.kind === 'class' && e.def.category === 'host');
}

/**
 * The endpoint entries of a method, its input and output types.
 * @internal
 */
export function endpointOf(
  cls: AnyClass,
  member: string,
): {
  readonly endpoints: readonly DecoratorEntry[];
  readonly input: TypeInput | undefined;
  readonly output: TypeInput | undefined;
} {
  const entries = registry.decoratorsOf(cls, { member });
  const typeOf = (def: DecoratorDef<IoOptions>): TypeInput | undefined =>
    (entries.find((e) => e.def.isA(def))?.options as IoOptions | undefined)?.type;
  return {
    endpoints: entries.filter((e) => e.def.category === 'endpoint'),
    input: typeOf(inputDef),
    output: typeOf(outputDef),
  };
}

/**
 * The context a class's endpoints run in.
 * @throws {DeveloperError} `leyyo.core.handler.no-host` when the class has no host decorator.
 */
export function contextOf(cls: AnyClass, where: string): string {
  const host = hostOf(cls);
  const context = host?.def.contexts?.[0];
  if (context === undefined) {
    throw new DeveloperError(
      'leyyo.core.handler.no-host',
      `${where} is not in a host class (e.g. @Controller); endpoints need one`,
      { target: where },
    );
  }
  return context;
}
