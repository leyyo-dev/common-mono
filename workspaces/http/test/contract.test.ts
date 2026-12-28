import { describe, onTestFinished, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ConflictError,
  DeveloperError,
  ErrorDef,
  Field,
  Fqn,
  getFqn,
  Input,
  Output,
  packageAssets,
  parseInput,
  stereotypes,
  typeRecords,
  registry,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';
import {
  Body,
  BodyLimit,
  contract,
  Cookie,
  declaredSourcesOf,
  Delete,
  EventStream,
  Get,
  Head,
  Header,
  HttpApi,
  HttpList,
  HttpPagination,
  inputShapes,
  isHttpFile,
  joinPath,
  Options,
  PAGE_LIMITS,
  PageQuery,
  Patch,
  Path,
  Post,
  Query,
  RouteDoc,
  routesOf,
  sourcesOf,
  Status,
  Throws,
  Upload,
  Version,
  mediaVersion,
  UnacceptableVersionError,
  UnsupportedVersionError,
  type HttpFile,
  type HttpRoute,
} from '@leyyo/common-http';
import en from '../src/assets/i18n/en.json' with { type: 'json' };

@ErrorDef({ message: 'Order {{orderId}} is locked' })
class OrderLockedError extends ConflictError {}

class OrderDto {
  @Field('leyyo.core.Integer')
  id!: number;
  @Field('leyyo.core.PlainText')
  title!: string;
}

class OrderIdDto {
  @Path()
  @Field('leyyo.core.Integer')
  orderId!: number;
}

class NewOrderDto {
  @Field('leyyo.core.PlainText')
  title!: string;
  @Header('Accept-Language')
  @Field('leyyo.core.PlainText | undefined')
  language?: string;
}

class OrderQuery extends PageQuery {
  @Field('leyyo.core.PlainText | undefined')
  title?: string;
}

class AvatarDto {
  @Path()
  @Field('leyyo.core.Integer')
  orderId!: number;
  @Body()
  @Field('leyyo.core.PlainText')
  caption!: string;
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

describe('contract', () => {
  test('[common-t1886] a part of the path that is not a whole parameter is no parameter; routesOf names it', () => {
    @HttpApi('/files')
    class FileApi {
      @Get('/:name.ext')
      byName(): Promise<void> {
        return contract();
      }
      @Get('/range/:from-:to/:kind')
      range(): Promise<void> {
        return contract();
      }
    }
    testMatch.same(
      routesOf(FileApi).map((r) => [r.params, r.partialParams]),
      [
        [[], [':name.ext']],
        [['kind'], [':from-:to']],
      ],
    );
  });

  test('[common-t2019] a route of routesOf holds no getters of its own and reads its types once, at their first access', () => {
    const [route] = routesOf(OrderApi);
    assert.ok(route !== undefined);
    // Its lazy fields are getters of its prototype, not closures made per route (server-533).
    const own = Object.getOwnPropertyNames(route).filter(
      (name) => Object.getOwnPropertyDescriptor(route, name)?.get !== undefined,
    );
    testMatch.same(own, []);
    const input = route.input;
    assert.ok(input !== undefined);
    assert.equal(route.input, input);
    assert.equal(route.inputClass, route.inputClass);
    assert.equal(route.output, route.output);
    assert.equal(route.inputFor, route.inputFor);
  });

  test('[common-t1148] routes carry the base path, method, parameters, status, errors and types', () => {
    const routes = routesOf(OrderApi);
    testMatch.same(
      routes.map((r) => `${r.method} ${r.path}`),
      [
        'GET /orders/:orderId',
        'GET /orders',
        'POST /orders',
        'DELETE /orders/:orderId',
        'POST /orders/:orderId/avatar',
      ],
    );
    testMatch.like(routes[0], { params: ['orderId'], throws: [OrderLockedError] });
    assert.equal(routes[0]?.inputClass, OrderIdDto);
    assert.equal(routes[4]?.status, 202);
    // A subclass (a controller, a remote) inherits the routes of its contract.
    class Sub extends OrderApi {}
    assert.equal(routesOf(Sub).length, 5);
  });

  test('[common-t1149] a field has one source, paths are checked, a contract method never runs', () => {
    const twoSources = () => {
      class Both {
        @Query()
        @Body()
        @Field('leyyo.core.PlainText')
        x!: string;
      }
      // Held at the import, thrown by the start's check (nvl-1016).
      registry.check();
      return routesOf(Both);
    };
    assert.equal(testTool.codeOf(twoSources), 'leyyo.core.decorator.conflict');
    assert.equal(
      testTool.codeOf(() => Get('orders/x y')),
      'leyyo.http.invalid-path',
    );
    assert.equal(
      testTool.codeOf(() => contract()),
      'leyyo.http.not-implemented',
    );
    assert.equal(
      testTool.codeOf(() => Status(404)),
      'leyyo.http.invalid-status',
    );
    assert.equal(
      testTool.codeOf(() => Header('Bad Header')),
      'leyyo.http.invalid-header',
    );
    assert.equal(
      testTool.codeOf(() => Upload({ maxSizeBytes: 0 })),
      'leyyo.http.invalid-upload',
    );
    assert.equal(
      testTool.codeOf(() => Upload({ maxCount: 1.5 })),
      'leyyo.http.invalid-upload',
    );
  });

  test('[common-t1150] a list sends only the paging it is given; an unpaged list sends an empty pagination', () => {
    const json = (list: HttpList<number>): unknown => JSON.parse(JSON.stringify(list));
    testMatch.same(json(HttpList.of([1, 2])), { items: [1, 2], pagination: {} });
    testMatch.same(json(HttpList.of([1], { limit: 5, more: true })), {
      items: [1],
      pagination: { limit: 5, more: true },
    });
  });

  test('[common-t2009] a list sends the token of its next page (AIP-158), left out on the last page', () => {
    const json = (list: HttpList<number>): unknown => JSON.parse(JSON.stringify(list));
    testMatch.same(json(HttpList.of([1], { limit: 1, total: 3, nextPageToken: 'abc' })), {
      items: [1],
      pagination: { limit: 1, total: 3, nextPageToken: 'abc' },
    });
    testMatch.same(json(HttpList.of([1], { limit: 1, more: false })), {
      items: [1],
      pagination: { limit: 1, more: false },
    });
  });

  test('[common-t1151] the list types have stable names', () => {
    assert.equal(getFqn(HttpList), 'leyyo.http.HttpList');
    assert.equal(getFqn(HttpPagination), 'leyyo.http.HttpPagination');
  });

  test('[common-t1152] paths join without empty parts', () => {
    assert.equal(joinPath('/orders', '/:id'), '/orders/:id');
    assert.equal(joinPath('', ''), '/');
  });

  test('[common-t1153] an event stream route carries its options; wrong ones are refused', () => {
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
    testMatch.same(
      routesOf(FeedApi).map((r) => r.eventStream),
      [{ id: 'seq', event: 'order-changed', retryMs: 3000 }, undefined],
    );
    assert.equal(
      testTool.codeOf(() => EventStream({ source: 'push' })),
      undefined,
    );
    for (const wrong of [
      { event: 'error' },
      { event: 'Order' },
      { id: ' ' },
      { retryMs: 0 },
      { source: 'both' as never },
    ]) {
      assert.equal(
        testTool.codeOf(() => EventStream(wrong)),
        'leyyo.http.invalid-event-stream',
      );
    }
  });

  test('[common-t2250] a field of one file takes one file unless maxCount says more; a list or an unknown keeps the form limit', () => {
    class GalleryDto {
      @Upload()
      @Field('leyyo.http.HttpFile')
      cover!: HttpFile;
      @Upload()
      @Field('leyyo.http.HttpFile | undefined')
      back?: HttpFile;
      @Upload()
      @Field('leyyo.http.HttpFile[]')
      photos!: HttpFile[];
      @Upload({ maxCount: 3 })
      @Field('leyyo.http.HttpFile')
      scan!: HttpFile;
      @Upload()
      @Field('leyyo.http.HttpFile | null')
      logo!: HttpFile | null;
      @Upload()
      @Field('unknown')
      any!: unknown;
    }
    @HttpApi('/galleries')
    class GalleryApi {
      @Post()
      @Input(GalleryDto)
      add(input: GalleryDto): Promise<void> {
        return contract(input);
      }
    }
    const [route] = routesOf(GalleryApi);
    assert.ok(route !== undefined);
    testMatch.same(
      sourcesOf(route, GalleryDto).map((s) => [s.field, s.maxCount]),
      [
        ['cover', 1],
        ['back', 1],
        ['photos', undefined],
        ['scan', 3],
        ['logo', 1],
        ['any', undefined],
      ],
    );
  });

  test('[common-t1984] @Head and @Options make HEAD and OPTIONS routes whose fields go to the query', () => {
    class ProbeDto {
      @Field('string')
      id!: string;
      @Field('string')
      kind!: string;
    }
    @HttpApi('/uploads')
    class UploadApi {
      @Head('/:id')
      @Input(ProbeDto)
      offset(input: ProbeDto): Promise<void> {
        return contract(input);
      }
      @Options()
      @Input(ProbeDto)
      discover(input: ProbeDto): Promise<void> {
        return contract(input);
      }
    }
    const routes = routesOf(UploadApi);
    testMatch.same(
      routes.map((r) => `${r.method} ${r.path}`),
      ['HEAD /uploads/:id', 'OPTIONS /uploads'],
    );
    testMatch.same(
      routes.map((r) => sourcesOf(r, ProbeDto).map((f) => f.source)),
      [
        ['path', 'query'],
        ['query', 'query'],
      ],
    );
    assert.equal(inputShapes.defaultSourceOf('HEAD'), 'query');
    assert.equal(inputShapes.defaultSourceOf('OPTIONS'), 'query');
    assert.equal(
      testTool.codeOf(() => Head('/x y')),
      'leyyo.http.invalid-path',
    );
  });

  test('[common-t1985] @BodyLimit gives a route its body limit; the method wins over the class', () => {
    @HttpApi('/files')
    @BodyLimit(1024)
    class FileApi {
      @Post()
      @BodyLimit(52_428_800)
      upload(): Promise<void> {
        return contract();
      }
      @Patch('/:id')
      append(): Promise<void> {
        return contract();
      }
    }
    @HttpApi('/plain')
    class PlainApi {
      @Post()
      create(): Promise<void> {
        return contract();
      }
    }
    testMatch.same(
      routesOf(FileApi).map((r) => r.bodyLimitBytes),
      [52_428_800, 1024],
    );
    assert.equal(routesOf(PlainApi)[0]?.bodyLimitBytes, undefined);
  });

  test('[common-t1986] @BodyLimit refuses anything but a whole number of bytes from 1', () => {
    for (const wrong of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      assert.equal(
        testTool.codeOf(() => BodyLimit(wrong)),
        'leyyo.http.invalid-body-limit',
      );
    }
    assert.equal(
      testTool.codeOf(() => BodyLimit(1)),
      undefined,
    );
  });
});

describe('sources', () => {
  test('[common-t1154] declared, a path parameter, else the query for GET and DELETE and the body otherwise', () => {
    const [one, list, create, , avatar] = routesOf(OrderApi);
    const by = (route: HttpRoute | undefined): Record<string, string> => {
      if (route?.inputClass === undefined) {
        throw new DeveloperError('test.no-input', 'the route has no input');
      }
      return Object.fromEntries(
        sourcesOf(route, route.inputClass).map((s) => [s.field, `${s.source}:${s.key}`]),
      );
    };
    testMatch.same(by(one), { orderId: 'path:orderId' });
    testMatch.same(by(list), {
      limit: 'query:limit',
      offset: 'query:offset',
      title: 'query:title',
    });
    testMatch.same(by(create), { title: 'body:title', language: 'header:accept-language' });
    testMatch.same(by(avatar), {
      orderId: 'path:orderId',
      caption: 'body:caption',
      image: 'upload:image',
    });
  });

  test('[common-t1155] a @Path field the path lacks is a developer error', () => {
    class Lost {
      @Path()
      @Field('leyyo.core.Integer')
      lineId!: number;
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
    assert.equal(
      testTool.codeOf(() => sourcesOf(route, Lost)),
      'leyyo.http.unknown-path-param',
    );
  });
});

describe('files and paging', () => {
  test('[common-t1156] a File is an HttpFile; the type masks its content', () => {
    assert.equal(isHttpFile(new File(['x'], 'a.txt', { type: 'text/plain' })), true);
    assert.equal(isHttpFile({ name: 'a' }), false);
  });

  test('[common-t1157] limit and offset are corrected into range, never refused', () => {
    const query = parseInput<OrderQuery>({ limit: '500', offset: '-3' }, OrderQuery);
    testMatch.like(query, { limit: 100, offset: 0 });
  });

  test('[common-t1158] limit and offset beyond their bounds are corrected, not refused by Integer', () => {
    const low = parseInput<OrderQuery>({ limit: '0', offset: '0' }, OrderQuery);
    testMatch.like(low, { limit: 1, offset: 0 });
    const high = parseInput<OrderQuery>({ limit: '7', offset: '9999999999' }, OrderQuery);
    testMatch.like(high, { limit: 7, offset: PAGE_LIMITS.maxOffset });
    assert.equal(PAGE_LIMITS.maxOffset, 2 ** 31 - 1);
  });
});

describe('cookies', () => {
  test('[common-t1159] a cookie field keeps its name as given, the field name by default', () => {
    class SessionDto {
      @Cookie('SessionId')
      @Field('leyyo.core.PlainText')
      session!: string;
      @Cookie()
      @Field('leyyo.core.PlainText | undefined')
      theme?: string;
    }
    const sources = declaredSourcesOf(SessionDto);
    testMatch.like(sources.get('session'), { source: 'cookie', key: 'SessionId' });
    testMatch.like(sources.get('theme'), { source: 'cookie', key: 'theme' });
  });

  test('[common-t1160] a bad cookie name and a second source are developer errors', () => {
    assert.equal(
      testTool.codeOf(() => Cookie('bad name')),
      'leyyo.http.invalid-cookie',
    );
    assert.equal(
      testTool.codeOf(() => Cookie('a;b')),
      'leyyo.http.invalid-cookie',
    );
    assert.equal(
      testTool.codeOf(() => {
        class Both {
          @Cookie()
          @Query()
          @Field('leyyo.core.PlainText')
          token!: string;
        }
        registry.check();
        return declaredSourcesOf(Both);
      }),
      'leyyo.core.decorator.conflict',
    );
  });
});

describe('stereotypes', () => {
  test('[common-t1161] an @HttpApi class is a contract', () => {
    @HttpApi('/stereo')
    class StereoApi {}
    assert.equal(stereotypes.has('contract'), true);
    assert.equal(stereotypes.of(StereoApi)?.kind, 'contract');
  });

  test('[common-t1162] contract files are *.api.ts', () => {
    assert.equal(stereotypes.info('contract').suffix, 'api');
  });
});

describe('versions', () => {
  const pick = (accept: string | undefined, contentType?: string, versions = [1, 2]): number =>
    mediaVersion.pick({ method: 'GET', path: '/orders', versions, accept, contentType });
  const refused = (fn: () => unknown): unknown => {
    try {
      fn();
    } catch (e) {
      return e;
    }
    return undefined;
  };

  test('[common-t1874] headers without parameters pick version 1 at once, when the route has it', () => {
    assert.equal(pick(undefined), 1);
    assert.equal(pick('application/json, */*', 'application/json'), 1);
    assert.equal(pick('*/*', undefined, [1]), 1);
    // A route without version 1 still refuses a client that names none.
    assert.ok(
      refused(() => pick('application/json', undefined, [2])) instanceof UnacceptableVersionError,
    );
    // A parameter goes the long way: the version it names wins.
    assert.equal(pick('application/json; version=2'), 2);
  });

  test('[common-t1163] a route is version 1 without @Version; one method and path may have several', () => {
    @HttpApi('/orders')
    class OrderApi {
      @Get('/:orderId')
      @Input(OrderIdDto)
      @Output(OrderDto)
      one(input: OrderIdDto): Promise<OrderDto> {
        return contract(input);
      }

      @Get('/:orderId')
      @Version(2)
      @Input(OrderIdDto)
      @Output(OrderDto)
      oneV2(input: OrderIdDto): Promise<OrderDto> {
        return contract(input);
      }
    }
    testMatch.same(
      routesOf(OrderApi).map((r) => [r.member, r.path, r.version]),
      [
        ['one', '/orders/:orderId', 1],
        ['oneV2', '/orders/:orderId', 2],
      ],
    );
    for (const wrong of [0, 1.5, -2]) {
      assert.equal(
        testTool.codeOf(() => Version(wrong)),
        'leyyo.http.invalid-version',
      );
    }
  });

  test('[common-t1164] Accept: no version means 1; the best q the route has wins; q=0 refuses', () => {
    assert.equal(pick(undefined), 1);
    assert.equal(pick(''), 1);
    assert.equal(pick('application/json'), 1);
    assert.equal(pick('application/json; version=2'), 2);
    assert.equal(pick('application/json;version="2"'), 2);
    assert.equal(pick('application/json; version=3, application/json;q=0.5'), 1);
    assert.equal(pick('application/json;q=0.5, application/json; version=2'), 2);
    assert.equal(pick('application/json; version=2, application/json;q=0.5', undefined, [1]), 1);
    assert.equal(pick('text/event-stream; version=2'), 2);
    assert.equal(pick('application/problem+json; version=2'), 2);
    // The version of another format is its own: Prometheus asks text/plain; version=0.0.4.
    assert.equal(pick('text/plain; version=0.0.4, */*;q=0.1', undefined, [1]), 1);
    const none = refused(() => pick('application/json; version=3'));
    assert.ok(none instanceof UnacceptableVersionError);
    testMatch.like(none.params, {
      method: 'GET',
      path: '/orders',
      version: '3',
      versions: '1, 2',
    });
    assert.ok(
      refused(() => pick('application/json; version=1;q=0, */*')) instanceof
        UnacceptableVersionError,
    );
    assert.ok(
      refused(() => pick('application/json', undefined, [2])) instanceof UnacceptableVersionError,
    );
    assert.ok(
      refused(() => pick('application/json; version=v2')) instanceof UnacceptableVersionError,
    );
  });

  test('[common-t1165] Content-Type: the body version wins; 415 when the route lacks it, 406 when Accept refuses it', () => {
    assert.equal(pick(undefined, 'application/json; version=2'), 2);
    assert.equal(pick('application/json', 'application/json; charset=utf-8; version=2'), 2);
    assert.equal(pick('application/json; version=2', 'application/json'), 2);
    assert.equal(pick(undefined, 'multipart/form-data; boundary=x'), 1);
    const unsupported = refused(() => pick(undefined, 'application/json; version=3'));
    assert.ok(unsupported instanceof UnsupportedVersionError);
    assert.equal(unsupported.params['$status'], 415);
    const unacceptable = refused(() =>
      pick('application/json; version=1', 'application/json; version=2'),
    );
    assert.ok(unacceptable instanceof UnacceptableVersionError);
    assert.equal(unacceptable.params['$status'], 406);
  });

  test('[common-t1166] a media type names versions from 2; version 1 is never written', () => {
    assert.equal(
      mediaVersion.of('application/json; charset=utf-8', 1),
      'application/json; charset=utf-8',
    );
    assert.equal(
      mediaVersion.of('application/json; charset=utf-8', 2),
      'application/json; charset=utf-8; version=2',
    );
    assert.equal(mediaVersion.ofContentType('application/json; version=2'), '2');
    assert.equal(mediaVersion.ofContentType('text/plain; version=0.0.4'), undefined);
  });

  test('[common-t1167] every error class has an en text', () => {
    const errors = (en as Record<string, Record<string, string> | undefined>)['leyyo.http.error'];
    const classes = [UnacceptableVersionError, UnsupportedVersionError];
    testMatch.same(Object.keys(errors ?? {}).sort(), classes.map((c) => c.name).sort());
  });

  test('[common-t1168] q=0 of another media type refuses no version', () => {
    assert.equal(pick('application/json, text/html;q=0', undefined, [1]), 1);
    assert.equal(pick('application/json;version=2, */*;q=0'), 2);
    assert.ok(
      refused(() => pick('application/json;q=0', undefined, [1])) instanceof
        UnacceptableVersionError,
    );
  });
});

describe('signatures from types.json', () => {
  @Fqn('contracttest.LineDto')
  class LineDto {
    @Path()
    @Field('leyyo.core.Integer')
    orderId!: number;
    @Field('leyyo.core.Integer')
    quantity!: number;
  }

  /** What a remote answers with: an interface, known only by its record. */
  interface Line {
    id: number;
  }

  @HttpApi('/orders')
  @Fqn('contract-test.LineApi')
  class LineApi {
    @Post('/:orderId/lines')
    create(input: LineDto): Promise<Line> {
      return contract(input);
    }

    @Get('/:orderId/lines/count')
    @Output('leyyo.core.PlainText')
    count(input: LineDto): Promise<Line> {
      return contract(input);
    }
  }

  test('[common-t1169] a route without @Input / @Output takes its types from the recorded signature, read at the first access', () => {
    // Read before the file exists: routesOf itself reads no types.json.
    const routes = routesOf(LineApi);
    class LineController extends LineApi {}
    const inherited = routesOf(LineController);
    const dir = mkdtempSync(join(tmpdir(), 'leyyo-route-signature-'));
    onTestFinished(() => {
      packageAssets.$testReset();
      typeRecords.$testReset();
      rmSync(dir, { recursive: true, force: true });
    });
    mkdirSync(join(dir, 'leyyo'));
    writeFileSync(
      join(dir, 'leyyo', 'types.json'),
      JSON.stringify({
        version: 1,
        package: { name: 'app' },
        types: { 'contracttest.Line': { fields: { id: { type: 'leyyo.core.Integer' } } } },
        handlers: {
          'contract-test.LineApi.create': {
            input: 'contracttest.LineDto',
            output: 'contracttest.Line',
          },
          'contract-test.LineApi.count': {
            input: 'contracttest.LineDto',
            output: 'contracttest.Line',
          },
        },
      }),
    );
    packageAssets.useAppDir(dir);
    typeRecords.$testReset();
    const [create, count] = routes;
    const [inheritedCreate] = inherited;
    assert.ok(create !== undefined && count !== undefined && inheritedCreate !== undefined);
    testMatch.like(create.input, { kind: 'ref', name: 'contracttest.LineDto' });
    assert.equal(create.inputClass, LineDto);
    testMatch.like(create.output, { kind: 'ref', name: 'contracttest.Line' });
    // What the remote does with the answer: it is cast to the recorded output.
    testMatch.same(parseInput({ id: '7' }, create.output ?? 'leyyo.core.PlainText'), { id: 7 });
    // A controller or a remote that extends the contract finds the contract's record.
    testMatch.like(inheritedCreate.output, { kind: 'ref', name: 'contracttest.Line' });
    // @Output wins over the record; the input still comes from it.
    testMatch.like(count.output, { kind: 'ref', name: 'leyyo.core.PlainText' });
    assert.equal(count.inputClass, LineDto);
  });
});

describe('input shapes', () => {
  /** The order part of a line: a parent of `LineInput`, recorded on its own. */
  interface OrderPart {
    orderId: number;
  }

  /** A line of an order: an interface, known only by its record. */
  interface LineInput extends OrderPart {
    quantity: number;
  }

  /** A list of the carts of an order, with a header and a cookie (server-330). */
  interface CartInput extends OrderPart {
    tenant: string;
    locale: string;
    cartId: string;
    status: string;
  }

  class NoteDto {
    @Path()
    @Field('leyyo.core.Integer')
    orderId!: number;
    @Header('Accept-Language')
    @Field('leyyo.core.PlainText')
    language!: string;
    @Field('leyyo.core.PlainText')
    text!: string;
  }

  @HttpApi('/orders')
  @Fqn('shape-test.LineApi')
  class LineApi {
    @Post('/:orderId/lines')
    create(input: LineInput): Promise<void> {
      return contract(input);
    }

    @Get('/:orderId/lines')
    list(input: LineInput): Promise<void> {
      return contract(input);
    }

    @Post('/:orderId/notes')
    @Input(NoteDto)
    note(input: NoteDto): Promise<void> {
      return contract(input);
    }

    @Post('/:orderId/raw')
    @Input('unknown')
    raw(input: unknown): Promise<void> {
      return contract(input);
    }

    @Get('/:orderId/carts')
    carts(input: CartInput): Promise<void> {
      return contract(input);
    }
  }

  /** Writes the types.json `leyyo extract` would write for `LineApi`, as the application's. */
  function recordTypes(): void {
    const dir = mkdtempSync(join(tmpdir(), 'leyyo-input-shape-'));
    onTestFinished(() => {
      packageAssets.$testReset();
      typeRecords.$testReset();
      rmSync(dir, { recursive: true, force: true });
    });
    mkdirSync(join(dir, 'leyyo'));
    const integer = { type: 'leyyo.core.Integer' };
    writeFileSync(
      join(dir, 'leyyo', 'types.json'),
      JSON.stringify({
        version: 1,
        package: { name: 'app' },
        types: {
          'shapetest.OrderPart': { fields: { orderId: integer } },
          'shapetest.LineInput': {
            extends: ['shapetest.OrderPart'],
            fields: { quantity: integer },
          },
          'shapetest.CartInput': {
            extends: ['shapetest.OrderPart'],
            fields: {
              tenant: { type: 'string', source: { from: 'header', name: 'Tenant-Id' } },
              locale: { type: 'string', source: { from: 'header' } },
              cartId: { type: 'string', source: { from: 'cookie', name: 'Cart' } },
              status: { type: 'string' },
            },
          },
        },
        handlers: {
          'shape-test.LineApi.create': { input: 'shapetest.LineInput', output: 'void' },
          'shape-test.LineApi.list': { input: 'shapetest.LineInput', output: 'void' },
          'shape-test.LineApi.carts': { input: 'shapetest.CartInput', output: 'void' },
        },
      }),
    );
    packageAssets.useAppDir(dir);
    typeRecords.$testReset();
  }

  const by = (sources: readonly { field: string; source: string; key: string }[]) =>
    Object.fromEntries(sources.map((s) => [s.field, `${s.source}:${s.key}`]));

  test('[common-t1321] an interface input takes its path parameters by name and its other fields by the method, inherited ones too', () => {
    recordTypes();
    const [create, list] = routesOf(LineApi);
    assert.ok(create !== undefined && list !== undefined);
    const created = inputShapes.of(create);
    assert.equal(created.kind, 'fields');
    assert.equal(created.name, 'shapetest.LineInput');
    testMatch.same(by(created.sources), { orderId: 'path:orderId', quantity: 'body:quantity' });
    testMatch.same(by(inputShapes.of(list).sources), {
      orderId: 'path:orderId',
      quantity: 'query:quantity',
    });
    // A default source given by the caller wins over the method's.
    testMatch.same(by(inputShapes.of(list, 'body').sources), {
      orderId: 'path:orderId',
      quantity: 'body:quantity',
    });
  });

  test("[common-t1983] a field of an interface marked InHeader or InCookie is read from its header (lower case) or its cookie (as given), by its name or the field's (server-330)", () => {
    recordTypes();
    const carts = routesOf(LineApi)[4];
    assert.ok(carts !== undefined);
    const shape = inputShapes.of(carts);
    testMatch.same(by(shape.sources), {
      orderId: 'path:orderId',
      tenant: 'header:tenant-id',
      locale: 'header:locale',
      cartId: 'cookie:Cart',
      status: 'query:status',
    });
    testMatch.same(
      shape.sources.filter((s) => s.isExplicit).map((s) => s.field),
      ['tenant', 'locale', 'cartId'],
    );
  });

  test('[common-t1322] a class input keeps its declared sources, as sourcesOf gives them', () => {
    const note = routesOf(LineApi)[2];
    assert.ok(note !== undefined);
    const shape = inputShapes.of(note);
    testMatch.like(shape, { kind: 'fields', name: 'NoteDto' });
    testMatch.same(by(shape.sources), {
      orderId: 'path:orderId',
      language: 'header:accept-language',
      text: 'body:text',
    });
  });

  test('[common-t1323] a type without recorded fields is a value; without a record the route has no input type', () => {
    const [create, , , raw] = routesOf(LineApi);
    assert.ok(create !== undefined && raw !== undefined);
    testMatch.same(inputShapes.of(raw), { kind: 'value', sources: [], name: undefined });
    // No types.json: the interface input is unknown, so the handler would get the request.
    testMatch.same(inputShapes.of(create), { kind: 'request', sources: [], name: undefined });
    assert.equal(inputShapes.defaultSourceOf('DELETE'), 'query');
    assert.equal(inputShapes.defaultSourceOf('PATCH'), 'body');
  });
});

describe('route doc and list actions', () => {
  test('[common-t1817] @RouteDoc gives a route its summary, description, parameter texts and x-leyyo; wrong texts fail', () => {
    @HttpApi('/nodes')
    class NodeApi {
      @Get('/tree')
      @RouteDoc({
        summary: 'One level of the tree',
        params: { parentId: 'The node whose children are wanted' },
        leyyo: { lookupTree: 'test.Node' },
      })
      @Input(PageQuery)
      tree(input: PageQuery): Promise<HttpList<string>> {
        return contract(input);
      }

      @Get()
      @Input(PageQuery)
      list(input: PageQuery): Promise<HttpList<string>> {
        return contract(input);
      }
    }
    const [tree, list] = routesOf(NodeApi);
    testMatch.same(tree?.doc, {
      summary: 'One level of the tree',
      params: { parentId: 'The node whose children are wanted' },
      leyyo: { lookupTree: 'test.Node' },
    });
    assert.equal(list?.doc, undefined);
    // A controller extending the contract sees the same doc.
    class NodeController extends NodeApi {}
    assert.equal(routesOf(NodeController)[0]?.doc?.summary, 'One level of the tree');
    assert.equal(
      testTool.codeOf(() => RouteDoc({ summary: ' ' })),
      'leyyo.http.invalid-route-doc',
    );
    assert.equal(
      testTool.codeOf(() => RouteDoc({ params: { kind: 3 as unknown as string } })),
      'leyyo.http.invalid-route-doc',
    );
    assert.equal(
      testTool.codeOf(() => RouteDoc({ leyyo: { 'lookup-tree': 'x' } })),
      'leyyo.http.invalid-route-doc',
    );
  });

  test('[common-t1981] @RouteDoc names the media types of the body in order; an empty, repeated or malformed list is refused', () => {
    class PatchApi {
      @Patch('/:id')
      @RouteDoc({ bodyMediaTypes: ['application/merge-patch+json', 'application/json'] })
      @Input(PageQuery)
      change(input: PageQuery): Promise<HttpList<string>> {
        return contract(input);
      }
    }
    testMatch.same(routesOf(PatchApi)[0]?.doc, {
      bodyMediaTypes: ['application/merge-patch+json', 'application/json'],
    });
    for (const bodyMediaTypes of [
      [],
      ['application/json', 'application/json'],
      ['application/json; charset=utf-8'],
      ['Application/JSON'],
      ['json'],
    ]) {
      assert.equal(
        testTool.codeOf(() => RouteDoc({ bodyMediaTypes })),
        'leyyo.http.invalid-route-doc',
      );
    }
  });

  test('[common-t1818] a list carries its own actions only when given; its JSON leaves them out otherwise', () => {
    const plain = HttpList.of(['a'], { limit: 10, offset: 0, total: 1 });
    assert.equal(plain.actions, undefined);
    testMatch.same(JSON.parse(JSON.stringify(plain)), {
      items: ['a'],
      pagination: { limit: 10, offset: 0, total: 1 },
    });
    const asked = HttpList.of(['a'], { limit: 10, offset: 0, total: 1 }, ['create']);
    testMatch.same(JSON.parse(JSON.stringify(asked)), {
      items: ['a'],
      pagination: { limit: 10, offset: 0, total: 1 },
      actions: ['create'],
    });
    testMatch.same(JSON.parse(JSON.stringify(HttpList.of([], {}, []))), {
      items: [],
      pagination: {},
      actions: [],
    });
  });
});
