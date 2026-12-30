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

_Leyyo’s shared core, DTO infrastructure, error types, and infrastructure contracts._

🟩 leyyo
🟩 monorepo

🟦 typescript

🟥 x-monorepo

# @leyyo/common-mono

Monorepo of the Leyyo platform. The components are published to npm on their own; each workspace versions on its own.

| Workspace                                                                              | Package                                                                        | Runs in                                   |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------- |
| [core](https://github.com/leyyo-dev/common-mono/tree/main/workspaces/core)             | [`@leyyo/core`](https://www.npmjs.com/package/@leyyo/core)                     | Node.js only (`x-be-component`)           |
| [http](https://github.com/leyyo-dev/common-mono/tree/main/workspaces/http)             | [`@leyyo/common-http`](https://www.npmjs.com/package/@leyyo/common-http)       | Node.js only (`x-be-component`)           |
| [i18n](https://github.com/leyyo-dev/common-mono/tree/main/workspaces/i18n)             | [`@leyyo/common-i18n`](https://www.npmjs.com/package/@leyyo/common-i18n)       | Node.js only (`x-be-component`)           |
| [testing](https://github.com/leyyo-dev/common-mono/tree/main/workspaces/testing)       | [`@leyyo/common-testing`](https://www.npmjs.com/package/@leyyo/common-testing) | Node.js only, in tests (`x-be-component`) |
| [playground](https://github.com/leyyo-dev/common-mono/tree/main/workspaces/playground) | [`@leyyo/playground`](https://www.npmjs.com/package/@leyyo/playground)         | a private demo application (`x-bare-app`) |

## Commands

| Command                     | What it does                                                                                                    |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `npm run check`             | type check, lint, format check, knip and the tests of every workspace                                           |
| `npm run fix`               | formats and fixes lint errors                                                                                   |
| `npm run build`             | builds every workspace, in order; in a fresh checkout `prebuild` first compiles what `leyyo build` itself needs |
| `npm run test:dist`         | tests the built `dist/` output                                                                                  |
| `npm run dev` / `npm start` | runs the playground                                                                                             |

Versions, commits and publishing go through the global leyyo CLI (`npm i -g @leyyo/cli-runner`):
`leyyo commit "<message>"`, `leyyo bump`, `leyyo publish`.

Coding rules: [CONTRIBUTING.md](CONTRIBUTING.md). Status: [docs/STATUS.md](docs/STATUS.md).
