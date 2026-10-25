import { DeveloperError } from '../errors/base.error.ts';
import { container as globalContainer, keyLabel, type Container } from '../di/container.ts';
import { parseInput } from '../pipeline/input.ts';
import { transform } from '../pipeline/output.ts';
import type { AnyClass, DecoratorEntry } from '../registry/registry.ts';
import { cast, toNode } from '../types/cast.ts';
import type { TypeNode } from '../types/node.ts';
import { HandlerContext } from './context.ts';
import { contextOf, endpointOf } from './endpoint.ts';
import { serialize, toErrorResult, type HandlerResult } from './result.ts';

/** Options of `compileHandler`. */
export interface CompileOptions {
  /** Where the host instance comes from; the global container by default. */
  readonly container?: Container;
}

/** What `compileHandler` worked out for one endpoint, once, at startup. */
export interface HandlerPlan {
  readonly context: string;
  readonly host: AnyClass;
  readonly member: string;
  /** The endpoint decorators of the method (e.g. its routes), with their options. */
  readonly endpoints: readonly DecoratorEntry[];
  readonly input: TypeNode | undefined;
  readonly output: TypeNode | undefined;
  /**
   * Runs one call: the input pipeline, the handler, the output pipeline. Never throws: errors
   * become an error result. `prepare` lets the transport put its own data into the context.
   */
  invoke(raw: unknown, prepare?: (ctx: HandlerContext) => void): Promise<HandlerResult>;
}

type Handler = (input: unknown, ctx: HandlerContext) => unknown;

/**
 * Works out everything about an endpoint once, at startup, so that no reflection happens while
 * requests run: its context (from the host class), its endpoint decorators, its input and output
 * types. A call then runs: input pipeline (`parseInput`) → handler → output cast (a whitelist:
 * only declared fields leave) → response pipes → serialization.
 * @throws {DeveloperError} `leyyo.core.handler.not-a-method`, `leyyo.core.handler.no-endpoint`,
 * `leyyo.core.handler.no-host`, `leyyo.core.handler.wrong-host`.
 */
export function compileHandler(
  cls: AnyClass,
  member: string,
  options: CompileOptions = {},
): HandlerPlan {
  const where = `${keyLabel(cls)}.${member}`;
  const method: unknown = (cls.prototype as Record<string, unknown>)[member];
  if (typeof method !== 'function') {
    throw new DeveloperError('leyyo.core.handler.not-a-method', `${where} is not a method`, {
      target: where,
    });
  }
  const { endpoints, input, output } = endpointOf(cls, member);
  if (endpoints.length === 0) {
    throw new DeveloperError(
      'leyyo.core.handler.no-endpoint',
      `${where} has no endpoint decorator (e.g. @Get, @OnEvent)`,
      { target: where },
    );
  }
  const context = contextOf(cls, where);
  const foreign = endpoints.filter((e) => !(e.def.contexts ?? []).includes(context));
  if (foreign.length > 0) {
    throw new DeveloperError(
      'leyyo.core.handler.wrong-host',
      `${foreign.map((e) => `@${e.def.fqn}`).join(', ')} cannot run in a ${context} host: ${where}`,
      { target: where, context, decorators: foreign.map((e) => e.def.fqn) },
    );
  }
  const inputNode = input === undefined ? undefined : toNode(input);
  const outputNode = output === undefined ? undefined : toNode(output);
  const container = options.container ?? globalContainer;

  return {
    context,
    host: cls,
    member,
    endpoints,
    input: inputNode,
    output: outputNode,
    async invoke(raw, prepare) {
      const ctx = new HandlerContext({ context, host: cls, member, raw });
      try {
        prepare?.(ctx);
        const value = inputNode === undefined ? raw : parseInput(raw, inputNode);
        const instance = container.get(cls) as Record<string, unknown>;
        const handler = instance[member] as Handler;
        const result: unknown = await handler.call(instance, value, ctx);
        const shaped = outputNode === undefined ? result : shapeOutput(result, outputNode, where);
        return { ok: true, body: serialize(transform(shaped, 'response')) };
      } catch (e) {
        return toErrorResult(e);
      }
    },
  };
}

/** Casts the result to the declared output type; a mismatch is a bug of the handler (500). */
function shapeOutput(result: unknown, node: TypeNode, where: string): unknown {
  try {
    return cast(result, node);
  } catch (e) {
    throw DeveloperError.from(e, `${where} returned a value that does not match its @Output`, {
      $code: 'leyyo.core.handler.invalid-output',
      // The wrapped TypeCheckError is a 400; a wrong output is the server's fault.
      $status: 500,
    });
  }
}
