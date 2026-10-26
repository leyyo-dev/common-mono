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

    ░████                    ░██   ░██    ░████
   ░██                       ░██         ░██
░████████░██████  ░███████░████████░██░████████░██    ░██
   ░██        ░██░██         ░██   ░██   ░██   ░██    ░██
   ░██   ░███████ ░███████   ░██   ░██   ░██   ░██    ░██
   ░██  ░██   ░██       ░██  ░██   ░██   ░██   ░██   ░███
   ░██   ░█████░██░███████    ░████░██   ░██    ░█████░██
                                                      ░██
                                                ░███████
```
<!-- banner:end -->
<!-- prettier-ignore-end -->

🟩 leyyo
🟩 http
🟩 fastify
🟩 provider

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

# @leyyo/http-fastify

The Fastify HTTP server of the Leyyo platform: Fastify serves the routes of `@leyyo/http`. The routes, the input pipeline, the errors and the answers are Leyyo's; Fastify only takes the requests and writes the answers.

```bash
npm install @leyyo/http-fastify @leyyo/http @leyyo/node @leyyo/core
```

```ts
import { FastifyProvider } from '@leyyo/http-fastify';

FastifyProvider.create()
  .fastify({ logger: false })
  .http({ port: 8040, contextPath: 'orders-api' })
  .attach();
```

Fastify parses JSON bodies within `bodyLimitBytes` (Fastify's own `bodyLimit` is overridden), multipart forms go through `@fastify/multipart` within `uploadLimitBytes`.

Fastify is installed by this package only; import it from here when the application needs it: `import { fastify } from '@leyyo/http-fastify'`. `native` is the Fastify instance.
