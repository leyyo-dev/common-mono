import type { StereotypeKind } from '../registry/stereotype.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { builtin } from '../registry/builtins.ts';
import {
  registry,
  type AnyClass,
  type DecoratorDef,
  type DecoratorEntry,
} from '../registry/registry.ts';
import { token } from '../di/token.ts';
import type { RuleSetRef } from '../pipeline/rule-set.ts';
import type { TypeInput } from '../types/cast.ts';

/** Specification of a host decorator (`@Controller`, `@EventHandler`...), for transport packages. */
export interface HostSpec<O> {
  readonly fqn: string;
  /** The one context its endpoints run in, e.g. `http`. */
  readonly context: string;
  /**
   * The role of its classes, defined by the transport package: `controller` (http), `listener`
   * (event), `scheduler` (cron)...; `host` by default.
   */
  readonly stereotype?: StereotypeKind;
  readonly validate?: (options: O) => void;
}

/** Specification of an endpoint decorator (`@Get`, `@OnEvent`...), for transport packages. */
export interface EndpointSpec<O> {
  readonly fqn: string;
  /**
   * The context it runs in, or several when one contract serves both ends (`['http',
   * 'http-client']`); its class must carry a host of one of them.
   */
  readonly context: string | readonly string[];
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
    stereotype: spec.stereotype ?? 'host',
    ...(spec.validate === undefined ? {} : { validate: spec.validate }),
  });
}

/** Defines an endpoint decorator: a method that runs as a handler in its context. */
export function defineEndpoint<O = undefined>(spec: EndpointSpec<O>): DecoratorDef<O> {
  return registry.define<O>({
    fqn: spec.fqn,
    targets: ['method'],
    category: 'endpoint',
    contexts: typeof spec.context === 'string' ? [spec.context] : spec.context,
    repeat: spec.repeat ?? 'once',
    ...(spec.validate === undefined ? {} : { validate: spec.validate }),
  });
}

/** Options of `@Input`. */
export interface InputOptions {
  /** Validation groups of this input; see `parseInput`. */
  readonly groups?: readonly string[];
  /** The group set the groups belong to: a set, its FQN, the default (`true`, default) or none. */
  readonly groupSet?: RuleSetRef;
}

/** Options of `@Output`. */
export interface OutputOptions {
  /** The view sent when no middleware picks one (`ctx.set(VIEW, ...)`). */
  readonly view?: string;
  /** The view set: a set, its FQN, the default (`true`, default) or none (`false`). */
  readonly viewSet?: RuleSetRef;
}

/** Options of `@Input` and `@Output` as stored. */
export interface IoOptions extends InputOptions, OutputOptions {
  readonly type: TypeInput;
}

/** The view a middleware picked for this call, e.g. `admin` for administrators. */
export const VIEW = token<string>('leyyo.core.View');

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
export const Input = inputDef.factory((type: TypeInput, options: InputOptions = {}) =>
  inputDef.decorate({ ...options, type }),
);

/**
 * The type of a handler's result, a whitelist of what is sent; its views and response pipes
 * run before it is serialized.
 */
export const Output = outputDef.factory((type: TypeInput, options: OutputOptions = {}) =>
  outputDef.decorate({ ...options, type }),
);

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
  readonly input: IoOptions | undefined;
  readonly output: IoOptions | undefined;
} {
  const entries = registry.decoratorsOf(cls, { member });
  const optionsOf = (def: DecoratorDef<IoOptions>): IoOptions | undefined =>
    entries.find((e) => e.def.isA(def))?.options as IoOptions | undefined;
  return {
    endpoints: entries.filter((e) => e.def.category === 'endpoint'),
    input: optionsOf(inputDef),
    output: optionsOf(outputDef),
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
      {
        target: where,
        hint: 'The host decorator of the class sets the context (http, event, ...) its endpoints run in.',
        fix: `Put the host decorator of the transport on the class of ${where}, e.g. @Controller() for HTTP endpoints.`,
      },
    );
  }
  return context;
}
