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

                           ░██
                           ░██
░████████  ░███████  ░████████ ░███████
░██    ░██░██    ░██░██    ░██░██    ░██
░██    ░██░██    ░██░██    ░██░█████████
░██    ░██░██    ░██░██   ░███░██
░██    ░██ ░███████  ░█████░██ ░███████
```
<!-- banner:end -->
<!-- prettier-ignore-end -->

🟩 leyyo
🟩 http
🟩 node-http
🟩 provider

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

# @leyyo/http-node

The `node:http` server of the Leyyo platform: the routes of `@leyyo/http` on Node's own HTTP server, without a framework. The smallest footprint and the fastest start, for containers (Google Cloud Run, Azure Container Apps, AWS App Runner and Fargate, Yandex Serverless Containers, Alibaba SAE).

```bash
npm install @leyyo/http-node @leyyo/http @leyyo/node @leyyo/core
```

```ts
import { NodeHttpProvider } from '@leyyo/http-node';

NodeHttpProvider.create()
  .node({ keepAliveTimeoutMs: 65_000 })
  .http({ port: 8040, contextPath: 'orders-api' })
  .attach();
```

Bodies are read by Leyyo (`readBody` of `@leyyo/http/server`): JSON within `bodyLimitBytes`, multipart forms within `uploadLimitBytes`. `native` is the `node:http` server.
