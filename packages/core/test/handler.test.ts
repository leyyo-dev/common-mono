import { describe, expect, it } from 'vitest';
import type { List } from '@leyyo/core';
import {
  BaseError,
  compileHandler,
  Container,
  definePipe,
  defineEndpoint,
  defineHost,
  defineValidator,
  DeveloperError,
  Field,
  HandlerContext,
  Input,
  Output,
  serialize,
  token,
  type AnyClass,
  type PublicError,
} from '@leyyo/core';

const controllerDef = defineHost({ fqn: 'handler-test.Controller', context: 'http' });
const Controller = controllerDef.factory(() => controllerDef.decorate());
const postDef = defineEndpoint<string>({ fqn: 'handler-test.Post', context: 'http' });
const Post = postDef.factory((path: string) => postDef.decorate(path));
const listenerDef = defineHost({ fqn: 'handler-test.Listener', context: 'event' });
const Listener = listenerDef.factory(() => listenerDef.decorate());

const NotEmpty = defineValidator({
  fqn: 'handler-test.NotEmpty',
  message: 'Must not be empty',
  check: (value) => (String(value).length > 0 ? undefined : {}),
});
const Upper = definePipe({
  fqn: 'handler-test.Upper',
  mode: 'beforeValidate',
  transform: (value) => (typeof value === 'string' ? value.toUpperCase() : value),
});
const Masked = definePipe({
  fqn: 'handler-test.Masked',
  mode: 'response',
  transform: () => '***',
});

class CreateOrderDto {
  @Field('text') @Upper() @NotEmpty() code!: string;
  @Field('integer') quantity!: number;
}

class OrderDto {
  @Field('text') code!: string;
  @Field('date') createdAt!: Date;
  @Field('List<text>') tags!: List<string>;
  @Field('text') @Masked() note!: string;
}

const TRACE = token<string>('handler-test.Trace');

@Controller()
class OrderController {
  @Post('/orders')
  @Input(CreateOrderDto)
  @Output(OrderDto)
  create(input: CreateOrderDto, ctx: HandlerContext): unknown {
    return {
      code: `${input.code}-${String(input.quantity)}-${ctx.find(TRACE) ?? 'none'}`,
      createdAt: new Date(Date.UTC(2026, 9, 25)),
      tags: ['a'],
      note: 'secret',
      password: 'never leaves',
    };
  }

  @Post('/raw')
  raw(input: unknown): unknown {
    return { echo: input };
  }

  @Post('/conflict')
  conflict(): never {
    throw new BaseError('Order is locked', { $code: 'handler-test.locked', $status: 409 });
  }

  @Post('/crash')
  crash(): never {
    throw new Error('db password is hunter2');
  }

  @Post('/wrong-output')
  @Output(OrderDto)
  wrongOutput(): unknown {
    return { code: 5 };
  }

  plain(): string {
    return 'not an endpoint';
  }
}

function plan(member: string, cls: AnyClass = OrderController) {
  return compileHandler(cls, member, { container: new Container({ classes: [cls] }) });
}

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    return e instanceof DeveloperError ? e.code : `not-developer-error: ${String(e)}`;
  }
  return undefined;
};

describe('[10.1] compiled handlers', () => {
  it('[10.1.1] runs input pipeline, handler, output whitelist, response pipes and serialization', async () => {
    const create = plan('create');
    expect(create.context).toBe('http');
    expect(create.endpoints.map((e) => e.options)).toEqual(['/orders']);
    const result = await create.invoke({ code: 'ab', quantity: '3' }, (ctx) => {
      ctx.set(TRACE, 't1');
    });
    expect(result).toEqual({
      ok: true,
      body: {
        code: 'AB-3-t1',
        createdAt: '2026-10-25T00:00:00.000Z',
        tags: ['a'],
        note: '***',
      },
    });
  });

  it('[10.1.2] answers invalid input with a 400 that lists every problem', async () => {
    const result = await plan('create').invoke({ code: '', quantity: 'x' });
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.status).toBe(400);
    expect(result.body.params['$code']).toBe('leyyo.core.validation.failed');
    expect(result.body.items?.map((item: PublicError) => item.params['path'])).toEqual([
      '$.code',
      '$.quantity',
    ]);
  });

  it('[10.1.3] keeps 4xx errors and hides 5xx ones', async () => {
    const conflict = await plan('conflict').invoke(undefined);
    expect(conflict).toMatchObject({
      ok: false,
      status: 409,
      body: { message: 'Order is locked', params: { $code: 'handler-test.locked' } },
    });
    const crash = await plan('crash').invoke(undefined);
    expect(crash).toMatchObject({ ok: false, status: 500, body: { message: 'Internal error' } });
    expect(JSON.stringify(crash.ok ? undefined : crash.body)).not.toContain('hunter2');
  });

  it('[10.1.4] a result that does not fit @Output is a 500', async () => {
    const result = await plan('wrongOutput').invoke(undefined);
    expect(result).toMatchObject({
      ok: false,
      status: 500,
      body: { params: { $code: 'leyyo.core.handler.invalid-output' } },
    });
  });

  it('[10.1.5] without @Input the handler gets the raw input', async () => {
    expect(await plan('raw').invoke({ a: 1 })).toEqual({ ok: true, body: { echo: { a: 1 } } });
  });

  it('[10.1.6] refuses what is not an endpoint of a matching host', () => {
    @Listener()
    class Mixed {
      @Post('/x') run(): void {
        // never called
      }
    }
    class NoHost {
      @Post('/y') run(): void {
        // never called
      }
    }
    expect(codeOf(() => plan('missing'))).toBe('leyyo.core.handler.not-a-method');
    expect(codeOf(() => plan('plain'))).toBe('leyyo.core.handler.no-endpoint');
    expect(codeOf(() => plan('run', NoHost))).toBe('leyyo.core.handler.no-host');
    expect(codeOf(() => plan('run', Mixed))).toBe('leyyo.core.handler.wrong-host');
  });
});

describe('[10.2] context and serialization', () => {
  it('[10.2.1] keeps typed values and tells when one is missing', () => {
    const ctx = new HandlerContext({ context: 'http', host: OrderController, member: 'x', raw: 1 });
    expect(ctx.find(TRACE)).toBeUndefined();
    expect(codeOf(() => ctx.get(TRACE))).toBe('leyyo.core.handler.missing-value');
    ctx.set(TRACE, 'abc');
    expect(ctx.get(TRACE)).toBe('abc');
    expect(ctx.elapsedMs).toBeGreaterThanOrEqual(0);
  });

  it('[10.2.2] turns values into plain JSON-ready data and refuses cycles', () => {
    expect(
      serialize({
        big: 10n,
        map: new Map([['k', new Set([1, 2])]]),
        skip: undefined,
        when: new Date(Number.NaN),
        list: [undefined, () => 1],
      }),
    ).toEqual({ big: '10', map: { k: [1, 2] }, when: null, list: [null, null] });
    const loop: Record<string, unknown> = {};
    loop['self'] = loop;
    expect(() => serialize(loop)).toThrow('Output has a circular reference');
  });
});
