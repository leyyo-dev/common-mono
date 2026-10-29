<!-- prettier-ignore-start -->
<!-- banner:start -->
```text
 ░███████  ░███████ ░█████████████ ░█████████████  ░███████ ░████████
░██    ░██░██    ░██░██   ░██   ░██░██   ░██   ░██░██    ░██░██    ░██
░██       ░██    ░██░██   ░██   ░██░██   ░██   ░██░██    ░██░██    ░██
░██    ░██░██    ░██░██   ░██   ░██░██   ░██   ░██░██    ░██░██    ░██
 ░███████  ░███████ ░██   ░██   ░██░██   ░██   ░██ ░███████ ░██    ░██

░█████████████  ░███████ ░████████  ░███████
░██   ░██   ░██░██    ░██░██    ░██░██    ░██
░██   ░██   ░██░██    ░██░██    ░██░██    ░██
░██   ░██   ░██░██    ░██░██    ░██░██    ░██
░██   ░██   ░██ ░███████ ░██    ░██ ░███████
```
<!-- banner:end -->
<!-- prettier-ignore-end -->

🟩 leyyo
🟩 monorepo

🟦 typescript

🟥 x-monorepo

# @leyyo/common-mono

Monorepo of the Leyyo platform. The components are published to npm on their own; all workspaces share one version.

| Workspace       | Folder                       | Package                  | Runs in                                                      |
| --------------- | ---------------------------- | ------------------------ | ------------------------------------------------------------ |
| core            | `workspaces/core`            | `@leyyo/core`            | Node.js only (`x-be-component`)                              |
| log-ecs         | `workspaces/log-ecs`         | `@leyyo/log-ecs`         | the Elastic log schema, Node.js (`x-be-component`)           |
| log-pino        | `workspaces/log-pino`        | `@leyyo/log-pino`        | the pino log writer, Node.js (`x-be-component`)              |
| server          | `workspaces/server`          | `@leyyo/server`          | the HTTP contract and the server, Node.js (`x-be-component`) |
| http-express    | `workspaces/http-express`    | `@leyyo/http-express`    | the Express server, Node.js (`x-be-component`)               |
| http-fastify    | `workspaces/http-fastify`    | `@leyyo/http-fastify`    | the Fastify server, Node.js (`x-be-component`)               |
| http-node       | `workspaces/http-node`       | `@leyyo/http-node`       | the `node:http` server, Node.js (`x-be-component`)           |
| http-aws-lambda | `workspaces/http-aws-lambda` | `@leyyo/http-aws-lambda` | the AWS Lambda server, Node.js (`x-be-component`)            |
| playground      | `workspaces/playground`      | `@leyyo/playground`      | a private demo application (`x-bare-app`)                    |

## Commands

| Command                     | What it does                                                          |
| --------------------------- | --------------------------------------------------------------------- |
| `npm run check`             | type check, lint, format check, knip and the tests of every workspace |
| `npm run fix`               | formats and fixes lint errors                                         |
| `npm run build`             | builds every workspace, in order                                      |
| `npm run test:dist`         | tests the built `dist/` output                                        |
| `npm run dev` / `npm start` | runs the playground                                                   |
| `npm run version:bump`      | raises the version of every workspace                                 |
| `npm run publish:npm`       | publishes the components that are not published yet                   |

Coding rules: [CONTRIBUTING.md](CONTRIBUTING.md). Status: [docs/STATUS.md](docs/STATUS.md).
