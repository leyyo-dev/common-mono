import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  catalog,
  compileHandler,
  Container,
  defineCheck,
  defineEndpoint,
  defineEnricher,
  defineHost,
  defineInterceptor,
  DeveloperError,
  Field,
  Fqn,
  ForbiddenError,
  Input,
  InputFor,
  Lifecycle,
  NoInput,
  RawInput,
  RawOutput,
  Registry,
  testResets,
  token,
  type AnyClass,
  type HandlerContext,
  registry,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

const controllerDef = defineHost({ fqn: 'inputfortest.Controller', context: 'http' });
const Controller = controllerDef.factory(() => controllerDef.decorate());
const patchDef = defineEndpoint({ fqn: 'inputfortest.Patch', context: 'http' });
const Patch = patchDef.factory(() => patchDef.decorate());

const JSON_PATCH = 'application/json-patch+json';

class MergeDto {
  @Field('leyyo.core.PlainText')
  name?: string;
}

@Fqn('inputfortest.OperationDto')
class OperationDto {
  @Field('leyyo.core.PlainText')
  op!: string;
  @Field('leyyo.core.PlainText')
  path!: string;
}

/** What the middleware and the handler of a call saw, in order. */
const seen: string[] = [];

const NAME = token<string>('inputfortest.Name');
const nameDef = defineEnricher({ fqn: 'inputfortest.Name', contexts: ['http'], stage: 'input' });
const Name = nameDef.factory(() => nameDef.decorate());
nameDef.setCallback((ctx) => {
  const input = ctx.input;
  ctx.set(NAME, Array.isArray(input) ? 'operations' : 'merge');
  seen.push(`enrich ${ctx.get(NAME)}`);
});
const notRootDef = defineCheck({
  fqn: 'inputfortest.NotRoot',
  contexts: ['http'],
  stage: 'input',
  failure: ForbiddenError,
});
const NotRoot = notRootDef.factory(() => notRootDef.decorate());
notRootDef.setCallback((ctx) => {
  seen.push('check');
  const input = ctx.input;
  return !(Array.isArray(input) && input.some((o) => (o as OperationDto).path === '/'));
});
const aroundDef = defineInterceptor({ fqn: 'inputfortest.Around', contexts: ['http'] });
const Around = aroundDef.factory(() => aroundDef.decorate());
aroundDef.setCallback(async (_ctx, _options, next) => {
  seen.push('> around');
  const result = await next();
  seen.push('< around');
  return result;
});

@Controller()
class RecordController {
  @Patch()
  @Input(MergeDto)
  @InputFor(JSON_PATCH, 'inputfortest.OperationDto[]')
  @Name()
  @NotRoot()
  @Around()
  @RawOutput()
  patch(input: MergeDto | OperationDto[], ctx: HandlerContext): unknown {
    seen.push('handler');
    return {
      mediaType: ctx.inputMediaType ?? null,
      kind: Array.isArray(input) ? 'operations' : 'merge',
      isOperation: Array.isArray(input) && input.every((o) => o instanceof OperationDto),
      isMerge: input instanceof MergeDto,
      name: ctx.find(NAME) ?? null,
    };
  }
}

function plan(cls: AnyClass, member: string) {
  return compileHandler(cls, member, { container: new Container({ classes: [cls] }) });
}

/** A call whose input came in `mediaType`, as a transport names it in `prepare`. */
function inType(mediaType: string | undefined): (ctx: HandlerContext) => void {
  return (ctx) => {
    ctx.$leyyo.setInputMediaType(mediaType);
  };
}

afterEach(async () => {
  seen.length = 0;
  catalog.$testReset();
  await testResets.$testRun();
});

describe('another input type by media type (common-1987)', () => {
  test('[common-t1997] a call in the media type of @InputFor runs the whole pipeline with its type; every other call with the main type', async () => {
    const patch = plan(RecordController, 'patch');
    testMatch.same([...patch.inputFor.keys()], [JSON_PATCH]);
    const operations = [{ op: 'replace', path: '/name' }];
    testMatch.like(await patch.invoke(operations, inType(JSON_PATCH)), {
      ok: true,
      body: {
        mediaType: JSON_PATCH,
        kind: 'operations',
        isOperation: true,
        isMerge: false,
        name: 'operations',
      },
    });
    // The input-stage enricher and check and the interceptor of the handler ran for it.
    testMatch.same(seen, ['enrich operations', 'check', '> around', 'handler', '< around']);
    seen.length = 0;
    for (const mediaType of ['application/merge-patch+json', 'application/json', undefined]) {
      testMatch.like(
        await patch.invoke({ name: 'ann' }, inType(mediaType)),
        {
          ok: true,
          body: { mediaType: mediaType ?? null, kind: 'merge', isMerge: true, name: 'merge' },
        },
        String(mediaType),
      );
    }
    testMatch.same(seen.slice(0, 5), ['enrich merge', 'check', '> around', 'handler', '< around']);
    // A call no transport named a media type for takes the main type.
    testMatch.like(await patch.invoke({ name: 'bob' }), { ok: true, body: { kind: 'merge' } });
  });

  test('[common-t1998] each type refuses what it does not take: an item of the array by its path, an array at $ of the main type', async () => {
    const patch = plan(RecordController, 'patch');
    const wrongItem = await patch.invoke([{ op: 'replace' }], inType(JSON_PATCH));
    testMatch.like(wrongItem, { ok: false, status: 422 });
    const error = wrongItem.ok ? undefined : wrongItem.error;
    assert.equal(error?.name, 'ValidationError');
    testMatch.like(
      (error as unknown as { leaves: { params: Record<string, unknown> }[] }).leaves[0],
      { params: { path: '$[0].path' } },
    );
    // The same array in another media type meets the main type, an object.
    testMatch.like(
      await patch.invoke([{ op: 'replace', path: '/x' }], inType('application/json')),
      {
        ok: false,
        status: 422,
      },
    );
    // The input-stage check runs on the checked operations.
    testMatch.like(await patch.invoke([{ op: 'remove', path: '/' }], inType(JSON_PATCH)), {
      ok: false,
      status: 403,
    });
    // A call that only checks stops after the input checks, with the type of its media type.
    seen.length = 0;
    const checked = await patch.invoke([{ op: 'add', path: '/a' }], (ctx) => {
      ctx.$leyyo.setInputMediaType(JSON_PATCH);
      ctx.$leyyo.validateOnly();
    });
    testMatch.like(checked, { ok: true, body: undefined });
    testMatch.same(seen, ['enrich operations', 'check']);
  });

  test('[common-t1999] refuses a media type that is not type/subtype in lower case, one given twice, and @InputFor beside no input', () => {
    assert.throws(
      () => InputFor('Application/JSON', MergeDto),
      testMatch.error({ code: 'leyyo.core.handler.invalid-input-for' }),
    );
    assert.throws(
      () => InputFor('application/json; charset=utf-8', MergeDto),
      testMatch.error({ code: 'leyyo.core.handler.invalid-input-for' }),
    );
    @Controller()
    class TwiceController {
      @Patch()
      @Input(MergeDto)
      @InputFor(JSON_PATCH, 'inputfortest.OperationDto[]')
      @InputFor(JSON_PATCH, MergeDto)
      @RawOutput()
      patch(input: unknown): unknown {
        return input;
      }
    }
    assert.throws(
      () => plan(TwiceController, 'patch'),
      testMatch.error({ code: 'leyyo.core.handler.repeated-input-for' }),
    );
    assert.throws(() => {
      @Controller()
      class RawController {
        @Patch()
        @RawInput()
        @InputFor(JSON_PATCH, MergeDto)
        @RawOutput()
        patch(input: unknown): unknown {
          return input;
        }
      }
      // Held at the import, thrown by the start's check (nvl-1016).
      registry.check();
      return RawController;
    }, DeveloperError);
    assert.throws(() => {
      @Controller()
      class NoneController {
        @Patch()
        @NoInput()
        @InputFor(JSON_PATCH, MergeDto)
        @RawOutput()
        patch(): unknown {
          return undefined;
        }
      }
      registry.check();
      return NoneController;
    }, DeveloperError);
    @Controller()
    class StreamController {
      @Patch()
      @Input(MergeDto)
      @InputFor(JSON_PATCH, MergeDto)
      @RawOutput()
      patch(input: unknown): unknown {
        return input;
      }
    }
    assert.throws(
      () =>
        compileHandler(StreamController, 'patch', {
          container: new Container({ classes: [StreamController] }),
          streamInput: true,
        }),
      testMatch.error({ code: 'leyyo.core.handler.input-for-conflict' }),
    );
  });

  test('[common-t2000] the start check resolves the type names of @InputFor like the main type', async () => {
    @Controller()
    class StaleController {
      @Patch()
      @Input(MergeDto)
      @InputFor(JSON_PATCH, 'inputfortest.Operation[]')
      @RawOutput()
      patch(input: unknown): unknown {
        return input;
      }
    }
    const container = new Container({ classes: [StaleController] });
    compileHandler(StaleController, 'patch', { container });
    const lifecycle = new Lifecycle({ container, registry: new Registry() });
    const error = await testTool.rejectionOf(lifecycle.start());
    assert.ok(error instanceof DeveloperError);
    assert.equal(error.code, 'leyyo.core.handler.unknown-type');
    assert.equal(error.params['handler'], 'StaleController.patch');
    assert.equal(error.params['part'], 'input');
    assert.equal(error.params['type'], 'inputfortest.Operation');
  });
});
