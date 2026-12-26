import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { Get, HttpApi, Path, Post, Status } from '@leyyo/common-http';

describe('route decorators typed by their target', () => {
  test('[common-t2262] a route decorator on a class, @HttpApi or @Status on a field and @Path on a method do not compile and are refused when the class is defined (nvl-1039)', () => {
    @HttpApi('/bikes')
    class BikesApi {
      @Path()
      bikeId = '';

      @Get('/:bikeId')
      @Status(200)
      one(): string {
        return this.bikeId;
      }

      @Post()
      create(): string {
        return this.bikeId;
      }
    }
    assert.equal(typeof BikesApi, 'function');
    assert.throws(() => {
      // @ts-expect-error -- a route decorator is a method decorator
      @Post()
      class Wrong {}
      return Wrong;
    });
    assert.throws(() => {
      class Wrong {
        // @ts-expect-error -- a contract's base path is a class decorator
        @HttpApi('/x')
        run(): string {
          return 'x';
        }
      }
      return Wrong;
    });
    assert.throws(() => {
      class Wrong {
        // @ts-expect-error -- a status is set on a class or a method
        @Status(201)
        count = 0;
      }
      return Wrong;
    });
    assert.throws(() => {
      class Wrong {
        // @ts-expect-error -- a path parameter is a field
        @Path()
        run(): string {
          return 'x';
        }
      }
      return Wrong;
    });
  });
});
