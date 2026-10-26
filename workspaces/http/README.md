<!-- prettier-ignore-start -->
<!-- banner:start -->
```text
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
🟩 rest
🟩 controller

🟦 typescript

🟥 x-js-component
🟥 x-mr-child

# @leyyo/http

HTTP for the Leyyo platform, in one package with two entry points:

- `@leyyo/http`: the contract, shared by servers and clients (also in browsers): `@HttpApi`,
  `@Get` / `@Post` / `@Put` / `@Patch` / `@Delete`, the field sources `@Path`, `@Query`,
  `@Header`, `@Body`, `@Upload`, `@Status`, `@Throws`, `HttpList` and `PageQuery`.
- `@leyyo/http/server`: `@Controller`, the HTTP server provider area and the server itself.
  The framework is a provider of its own package (`@leyyo/http-express`, `@leyyo/http-fastify`).

```bash
npm install @leyyo/http @leyyo/node @leyyo/core
```

```ts
import { contract, Get, HttpApi, Path, Post } from '@leyyo/http';
import { Controller } from '@leyyo/http/server';

class OrderIdDto {
  @Path() @Field('integer') orderId!: number;
}

@HttpApi('/orders')
class OrderApi {
  @Get('/:orderId') @Input(OrderIdDto) @Output(OrderDto)
  one(input: OrderIdDto): Promise<OrderDto> {
    return contract(input);
  }
}

@Controller()
class OrderController extends OrderApi {
  override async one(input: OrderIdDto): Promise<OrderDto> { ... }
}
```

A field without a source decorator comes from the query (`GET`, `DELETE`) or the body (`POST`,
`PUT`, `PATCH`), or from the path when the route has a parameter of its name. A list route
declares `@Output(HttpList.type(OrderDto))` and returns `HttpList.of(items, { total, offset })`:
the answer is a plain array with `Total-Count` and `Result-Offset` headers.

In tests, `MemoryHttpProvider` answers requests without a network:
`MemoryHttpProvider.create().attach()`, `httpServer.mount()`, then `inject({ method, path })`.

Writing a provider: extend `HttpServerProvider` and `HttpServerSetup` for a framework that listens, or `HttpFunctionProvider` for a function platform (no port; `dispatch` answers one request, `startFunction()` starts the application on the first call). `readBody` reads JSON and multipart bodies within the limits, `HttpRouter` finds routes for providers without a router, and `errorReply` gives the public error body of errors that happen before a handler runs.
