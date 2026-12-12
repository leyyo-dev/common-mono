import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  catalog,
  compileHandler,
  getFqn,
  Container,
  defineEndpoint,
  defineHost,
  defineUnit,
  DeveloperError,
  Dto,
  Field,
  Fqn,
  generic,
  Input,
  Lifecycle,
  Output,
  Registry,
  testResets,
} from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

const controllerDef = defineHost({ fqn: 'handlertypestest.Controller', context: 'http' });
const Controller = controllerDef.factory(() => controllerDef.decorate());
const postDef = defineEndpoint({ fqn: 'handlertypestest.Post', context: 'http' });
const Post = postDef.factory(() => postDef.decorate());

@Fqn('handlertypestest.ItemDto')
class ItemDto {
  @Field('string')
  name!: string;
}

@Dto({ params: ['T'] })
class PageDto<T> {
  @Field('T[]')
  items!: T[];
}

@Fqn('handlertypestest.ExtraDto')
class ExtraDto {
  @Field('string')
  label!: string;
}

/** A stale FQN after a rename: `handlertypestest.Extra` is now `handlertypestest.ExtraDto`. */
class BikeDto {
  @Field('string')
  name!: string;
  @Field('handlertypestest.Extra[]')
  extras!: unknown[];
}

/** A start over a container of its own, with the handlers compiled into it. */
function setup(...handlers: [AnyHost, string][]): { container: Container; lifecycle: Lifecycle } {
  const container = new Container({ classes: handlers.map(([cls]) => cls) });
  for (const [cls, member] of handlers) {
    compileHandler(cls, member, { container });
  }
  return { container, lifecycle: new Lifecycle({ container, registry: new Registry() }) };
}

type AnyHost = abstract new (...args: never[]) => unknown;

afterEach(async () => {
  catalog.$testReset();
  await testResets.$testRun();
});

describe('the start check of the handlers types', () => {
  test('[common-t1815] fails the start for a type name no module defines, with the handler, the field and the FQN; a generic DTO passes', async () => {
    @Controller()
    class BikeController {
      @Post()
      @Input(BikeDto)
      @Output(generic(PageDto, ItemDto))
      save(input: BikeDto): PageDto<ItemDto> {
        return Object.assign(new PageDto<ItemDto>(), { items: [{ name: input.name }] });
      }
    }
    @Controller()
    class StockController {
      @Post()
      @Input('handlertypestest.Missing')
      @Output(generic(PageDto, ItemDto))
      check(): PageDto<ItemDto> {
        return new PageDto<ItemDto>();
      }
    }
    @Controller()
    class ItemController {
      @Post()
      @Input(ItemDto)
      @Output(generic(PageDto, ItemDto))
      list(input: ItemDto): PageDto<ItemDto> {
        return Object.assign(new PageDto<ItemDto>(), { items: [input] });
      }
    }

    // Compiling resolves nothing yet: the names may still be defined before the start.
    const failing = setup([BikeController, 'save']);
    const error = await testTool.rejectionOf(failing.lifecycle.start());
    assert.ok(error instanceof DeveloperError);
    assert.equal(error.code, 'leyyo.core.handler.unknown-type');
    assert.equal(error.params['handler'], 'BikeController.save');
    assert.equal(error.params['field'], 'BikeDto.extras');
    assert.equal(error.params['type'], 'handlertypestest.Extra');
    assert.match(String(error.params['fix']), /import type/);
    // The renamed class is named, so the fix needs no search (common-t1815).
    assert.deepEqual(error.params['near'], [getFqn(ExtraDto)]);
    assert.match(
      String(error.params['fix']),
      /Near names registered now: handlertypestest\.ExtraDto\./,
    );

    // A handler's own type names an unknown FQN: no field.
    const own = setup([StockController, 'check']);
    const ownError = await testTool.rejectionOf(own.lifecycle.start());
    assert.ok(ownError instanceof DeveloperError);
    assert.equal(ownError.code, 'leyyo.core.handler.unknown-type');
    assert.equal(ownError.params['field'], undefined);
    assert.equal(ownError.params['part'], 'input');

    // A generic DTO's own parameter (`T`) is no type name; its argument is checked.
    const passing = setup([ItemController, 'list']);
    await passing.lifecycle.start();
    await passing.lifecycle.stop();
  });

  test('[common-t1899] a misspelled format in a field of an output DTO fails the start, naming the format meant', async () => {
    @Fqn('handlertypestest.LabelDto')
    class LabelDto {
      @Field('leyyo.core.PlainTxt')
      text!: string;
    }
    @Controller()
    class LabelController {
      @Post()
      @Output(LabelDto)
      read(): LabelDto {
        return Object.assign(new LabelDto(), { text: 'a' });
      }
    }
    const error = await testTool.rejectionOf(setup([LabelController, 'read']).lifecycle.start());
    assert.ok(error instanceof DeveloperError);
    assert.equal(error.code, 'leyyo.core.handler.unknown-type');
    assert.equal(error.params['part'], 'output');
    assert.equal(error.params['field'], 'LabelDto.text');
    assert.equal(error.params['type'], 'leyyo.core.PlainTxt');
    assert.deepEqual(error.params['near'], ['leyyo.core.PlainText']);
  });

  test('[common-t1816] after the start a compiled handler is checked at once, and a unit loaded later fails its load', async () => {
    @Controller()
    class LateController {
      @Post()
      @Input(BikeDto)
      @Output(ItemDto)
      save(input: BikeDto): ItemDto {
        return Object.assign(new ItemDto(), { name: input.name });
      }
    }
    const { container, lifecycle } = setup();
    await lifecycle.start();
    // A handler compiled while running (a lazy controller) for a started container.
    assert.equal(
      testTool.codeOf(() => compileHandler(LateController, 'save', { container })),
      'leyyo.core.handler.unknown-type',
    );

    // The handlers of a unit loaded after the start are checked before its classes serve.
    const reports = () => import('./fixtures/unit-handler-types.ts');
    defineUnit('handlertypestest.unit.Reports', {
      entries: { 'handlertypestest.unit.ReportJob': reports },
    });
    const loadError = await testTool.rejectionOf(
      catalog.resolve('handlertypestest.unit.ReportJob', { container, lifecycle }),
    );
    assert.ok(loadError instanceof DeveloperError);
    assert.equal(loadError.code, 'leyyo.core.handler.unknown-type');
    assert.equal(loadError.params['handler'], 'ReportJob.run');
    assert.equal(loadError.params['field'], 'ReportDto.lines');
    assert.equal(loadError.params['type'], 'handlertypestest.unit.Gone');
    await lifecycle.stop();
  });
});
