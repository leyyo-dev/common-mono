import { describe, expect, it } from 'vitest';
import {
  ConflictError,
  DeveloperError,
  ErrorDef,
  Field,
  getFqn,
  Input,
  Output,
  parseInput,
  stereotypes,
} from '@leyyo/core';
import {
  Body,
  contract,
  Cookie,
  declaredSourcesOf,
  Delete,
  EventStream,
  Get,
  Header,
  HttpApi,
  HttpList,
  HttpPagination,
  isHttpFile,
  joinPath,
  PageQuery,
  Path,
  Post,
  Query,
  routesOf,
  sourcesOf,
  Status,
  Throws,
  Upload,
  type HttpFile,
  type HttpRoute,
} from '@leyyo/common-http';

@ErrorDef({ message: 'Order {{orderId}} is locked' })
class OrderLockedError extends ConflictError {}

class OrderDto {
  @Field('integer') id!: number;
  @Field('text') title!: string;
}

class OrderIdDto {
  @Path() @Field('integer') orderId!: number;
}

class NewOrderDto {
  @Field('text') title!: string;
  @Header('Accept-Language') @Field('text | undefined') language?: string;
}

class OrderQuery extends PageQuery {
  @Field('text | undefined') title?: string;
}

class AvatarDto {
  @Path() @Field('integer') orderId!: number;
  @Body() @Field('text') caption!: string;
  @Upload({ maxSizeBytes: 10, types: ['image/png'] })
  @Field('leyyo.http.HttpFile')
  image!: HttpFile;
}

@HttpApi('/orders')
class OrderApi {
  @Get('/:orderId')
  @Input(OrderIdDto)
  @Output(OrderDto)
  @Throws(OrderLockedError)
  one(input: OrderIdDto): Promise<OrderDto> {
    return contract(input);
  }

  @Get()
  @Input(OrderQuery)
  @Output(HttpList.type(OrderDto))
  list(input: OrderQuery): Promise<HttpList<OrderDto>> {
    return contract(input);
  }

  @Post()
  @Input(NewOrderDto)
  @Output(OrderDto)
  create(input: NewOrderDto): Promise<OrderDto> {
    return contract(input);
  }

  @Delete('/:orderId')
  @Input(OrderIdDto)
  remove(input: OrderIdDto): Promise<void> {
    return contract(input);
  }

  @Post('/:orderId/avatar')
  @Input(AvatarDto)
  @Status(202)
  avatar(input: AvatarDto): Promise<{ size: number }> {
    return contract(input);
  }
}

/** The error `fn` throws; a test without one fails here. */
function thrown(fn: () => unknown): DeveloperError {
  try {
    fn();
  } catch (e) {
    return e as DeveloperError;
  }
  throw new DeveloperError('test.no-error', 'nothing was thrown');
}

describe('[1.1] contract', () => {
  it('[1.1.1] routes carry the base path, method, parameters, status, errors and types', () => {
    const routes = routesOf(OrderApi);
    expect(routes.map((r) => `${r.method} ${r.path}`)).toEqual([
      'GET /orders/:orderId',
      'GET /orders',
      'POST /orders',
      'DELETE /orders/:orderId',
      'POST /orders/:orderId/avatar',
    ]);
    expect(routes[0]).toMatchObject({ params: ['orderId'], throws: [OrderLockedError] });
    expect(routes[0]?.inputClass).toBe(OrderIdDto);
    expect(routes[4]?.status).toBe(202);
    // A subclass (a controller, a remote) inherits the routes of its contract.
    class Sub extends OrderApi {}
    expect(routesOf(Sub)).toHaveLength(5);
  });

  it('[1.1.2] a field has one source, paths are checked, a contract method never runs', () => {
    const twoSources = () => {
      class Both {
        @Query() @Body() @Field('text') x!: string;
      }
      return routesOf(Both);
    };
    expect(thrown(twoSources).code).toBe('leyyo.core.decorator.conflict');
    expect(thrown(() => Get('orders/x y')).code).toBe('leyyo.http.invalid-path');
    expect(thrown(() => contract()).code).toBe('leyyo.http.not-implemented');
    expect(thrown(() => Status(404)).code).toBe('leyyo.http.invalid-status');
    expect(thrown(() => Header('Bad Header')).code).toBe('leyyo.http.invalid-header');
    expect(thrown(() => Upload({ maxSizeBytes: 0 })).code).toBe('leyyo.http.invalid-upload');
  });

  it('[1.1.3] a list sends only the paging it is given; an unpaged list sends an empty pagination', () => {
    const json = (list: HttpList<number>): unknown => JSON.parse(JSON.stringify(list));
    expect(json(HttpList.of([1, 2]))).toEqual({ items: [1, 2], pagination: {} });
    expect(json(HttpList.of([1], { limit: 5, more: true }))).toEqual({
      items: [1],
      pagination: { limit: 5, more: true },
    });
  });

  it('[1.1.4] the list types have stable names', () => {
    expect(getFqn(HttpList)).toBe('leyyo.http.HttpList');
    expect(getFqn(HttpPagination)).toBe('leyyo.http.HttpPagination');
  });

  it('[1.1.5] paths join without empty parts', () => {
    expect(joinPath('/orders', '/:id')).toBe('/orders/:id');
    expect(joinPath('', '')).toBe('/');
  });

  it('[1.1.6] an event stream route carries its options; wrong ones are refused', () => {
    @HttpApi('/feeds')
    class FeedApi {
      @Get('/orders')
      @EventStream({ id: 'seq', event: 'order-changed', retryMs: 3000 })
      @Output(OrderDto)
      orders(): AsyncIterable<OrderDto> {
        return contract();
      }

      @Get('/one')
      @Output(OrderDto)
      one(): Promise<OrderDto> {
        return contract();
      }
    }
    expect(routesOf(FeedApi).map((r) => r.eventStream)).toEqual([
      { id: 'seq', event: 'order-changed', retryMs: 3000 },
      undefined,
    ]);
    for (const wrong of [{ event: 'error' }, { event: 'Order' }, { id: ' ' }, { retryMs: 0 }]) {
      expect(thrown(() => EventStream(wrong)).code).toBe('leyyo.http.invalid-event-stream');
    }
  });
});

describe('[1.2] sources', () => {
  it('[1.2.1] declared, a path parameter, else the query for GET and DELETE and the body otherwise', () => {
    const [one, list, create, , avatar] = routesOf(OrderApi);
    const by = (route: HttpRoute | undefined): Record<string, string> => {
      if (route?.inputClass === undefined) {
        throw new DeveloperError('test.no-input', 'the route has no input');
      }
      return Object.fromEntries(
        sourcesOf(route, route.inputClass).map((s) => [s.field, `${s.source}:${s.key}`]),
      );
    };
    expect(by(one)).toEqual({ orderId: 'path:orderId' });
    expect(by(list)).toEqual({
      limit: 'query:limit',
      offset: 'query:offset',
      title: 'query:title',
    });
    expect(by(create)).toEqual({ title: 'body:title', language: 'header:accept-language' });
    expect(by(avatar)).toEqual({
      orderId: 'path:orderId',
      caption: 'body:caption',
      image: 'upload:image',
    });
  });

  it('[1.2.2] a @Path field the path lacks is a developer error', () => {
    class Lost {
      @Path() @Field('integer') lineId!: number;
    }
    @HttpApi('/lines')
    class LineApi {
      @Get()
      @Input(Lost)
      one(input: Lost): Promise<void> {
        return contract(input);
      }
    }
    const [route] = routesOf(LineApi);
    if (route === undefined) {
      throw new DeveloperError('test.no-route', 'LineApi has no route');
    }
    expect(thrown(() => sourcesOf(route, Lost)).code).toBe('leyyo.http.unknown-path-param');
  });
});

describe('[1.3] files and paging', () => {
  it('[1.3.1] a File is an HttpFile; the type masks its content', () => {
    expect(isHttpFile(new File(['x'], 'a.txt', { type: 'text/plain' }))).toBe(true);
    expect(isHttpFile({ name: 'a' })).toBe(false);
  });

  it('[1.3.2] limit and offset are corrected into range, never refused', () => {
    const query = parseInput<OrderQuery>({ limit: '500', offset: '-3' }, OrderQuery);
    expect(query).toMatchObject({ limit: 100, offset: 0 });
  });
});

describe('[1.4] cookies', () => {
  it('[1.4.1] a cookie field keeps its name as given, the field name by default', () => {
    class SessionDto {
      @Cookie('SessionId') @Field('text') session!: string;
      @Cookie() @Field('text | undefined') theme?: string;
    }
    const sources = declaredSourcesOf(SessionDto);
    expect(sources.get('session')).toMatchObject({ source: 'cookie', key: 'SessionId' });
    expect(sources.get('theme')).toMatchObject({ source: 'cookie', key: 'theme' });
  });

  it('[1.4.2] a bad cookie name and a second source are developer errors', () => {
    expect(thrown(() => Cookie('bad name')).code).toBe('leyyo.http.invalid-cookie');
    expect(thrown(() => Cookie('a;b')).code).toBe('leyyo.http.invalid-cookie');
    expect(
      thrown(() => {
        class Both {
          @Cookie() @Query() @Field('text') token!: string;
        }
        return declaredSourcesOf(Both);
      }).code,
    ).toBe('leyyo.core.decorator.conflict');
  });
});

describe('[1.5] stereotypes', () => {
  it('[1.5.1] an @HttpApi class is a contract', () => {
    @HttpApi('/stereo')
    class StereoApi {}
    expect(stereotypes.has('contract')).toBe(true);
    expect(stereotypes.of(StereoApi)?.kind).toBe('contract');
  });

  it('[1.5.2] contract files are *.api.ts', () => {
    expect(stereotypes.info('contract').suffix).toBe('api');
  });
});
