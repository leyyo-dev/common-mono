<!-- prettier-ignore-start -->
<!-- banner:start -->
```text
 ░███████  ░███████ ░█████████████ ░█████████████  ░███████ ░████████
░██    ░██░██    ░██░██   ░██   ░██░██   ░██   ░██░██    ░██░██    ░██
░██       ░██    ░██░██   ░██   ░██░██   ░██   ░██░██    ░██░██    ░██
░██    ░██░██    ░██░██   ░██   ░██░██   ░██   ░██░██    ░██░██    ░██
 ░███████  ░███████ ░██   ░██   ░██░██   ░██   ░██ ░███████ ░██    ░██

░██         ░██      ░██
░██         ░██      ░██
░████████░████████░████████░████████
░██    ░██  ░██      ░██   ░██    ░██
░██    ░██  ░██      ░██   ░██    ░██
░██    ░██  ░██      ░██   ░███   ░██
░██    ░██   ░████    ░████░██░█████
                           ░██
                           ░██
```
<!-- banner:end -->
<!-- prettier-ignore-end -->

🟩 leyyo
🟩 http
🟩 contract
🟩 rest

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

# @leyyo/common-http

The HTTP contract of the Leyyo platform for Node.js. One contract class describes an API; the
server (`@leyyo/server`, leyyo/server-mono) serves it for incoming requests, the remote client
(`@leyyo/http`, leyyo/http-mono) calls it for outgoing ones.

```ts
import { Field, Input, Output } from '@leyyo/core';
import { contract, Get, HttpApi, HttpList, PageQuery, Path, Throws } from '@leyyo/common-http';

class OrderIdDto {
  @Path() @Field('integer') orderId!: number;
}

@HttpApi('/orders')
export class OrderApi {
  @Get('/:orderId')
  @Input(OrderIdDto)
  @Output(OrderDto)
  @Throws(OrderLockedError)
  one(input: OrderIdDto): Promise<OrderDto> {
    return contract(input);
  }

  @Get()
  @Input(PageQuery)
  @Output(HttpList.type(OrderDto))
  list(input: PageQuery): Promise<HttpList<OrderDto>> {
    return contract(input);
  }
}
```

| Part                                                             | What it is                                                                       |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `@HttpApi(path)`                                                 | the base path of the contract                                                    |
| `@Get`, `@Post`, `@Put`, `@Patch`, `@Delete`                     | a route below it                                                                 |
| `@Path`, `@Query`, `@Header(name?)`, `@Body`, `@Upload(options)` | where a field of the input is                                                    |
| `@Status(code)`                                                  | the success status, when not the default                                         |
| `@Throws(...errors)`                                             | the errors the route can answer with                                             |
| `@EventStream(options)`                                          | the route answers server-sent events, one per item of `@Output`                  |
| `contract(input)`                                                | the body of a contract method; the server overrides it, the client never runs it |
| `HttpList<T>`, `PageQuery`, `HttpFile`                           | list answers, paging, uploaded files                                             |
| `routesOf(cls)`, `sourcesOf(route, cls)`                         | the routes of a class, the source of every field                                 |

A field without a source decorator is a path parameter when the path has one of its name,
otherwise in the query for `GET` and `DELETE` and in the body for the others.

An event stream route returns an async iterable; each item, checked by `@Output`, is the data of
one event. `@EventStream({ id: 'seq', event: 'order-changed', retryMs: 3000, keepAliveMs })`
takes the event id from a field of each item, names every event, tells clients how long to wait
before they connect again, and sends a comment after `keepAliveMs` (15 seconds) without an event.
A client that connects again sends the last id in `Last-Event-ID`; the input reads it with
`@Header('Last-Event-ID')`:

```ts
class OrderFeedQuery {
  @Header('Last-Event-ID') @Field('text | undefined') lastEventId?: string;
}

@Get('/feed')
@EventStream({ id: 'seq' })
@Input(OrderFeedQuery)
@Output(OrderChanged)
feed(input: OrderFeedQuery): AsyncIterable<OrderChanged> {
  return contract(input);
}
```
