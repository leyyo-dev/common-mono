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

Monorepo of the Leyyo platform. The components are published to npm on their own; each workspace versions on its own.

| Workspace  | Folder                  | Package              | Runs in                                   |
| ---------- | ----------------------- | -------------------- | ----------------------------------------- |
| core       | `workspaces/core`       | `@leyyo/core`        | Node.js only (`x-be-component`)           |
| http       | `workspaces/http`       | `@leyyo/common-http` | Node.js only (`x-be-component`)           |
| i18n       | `workspaces/i18n`       | `@leyyo/common-i18n` | Node.js only (`x-be-component`)           |
| playground | `workspaces/playground` | `@leyyo/playground`  | a private demo application (`x-bare-app`) |

## Commands

| Command                     | What it does                                                          |
| --------------------------- | --------------------------------------------------------------------- |
| `npm run check`             | type check, lint, format check, knip and the tests of every workspace |
| `npm run fix`               | formats and fixes lint errors                                         |
| `npm run build`             | builds every workspace, in order                                      |
| `npm run test:dist`         | tests the built `dist/` output                                        |
| `npm run dev` / `npm start` | runs the playground                                                   |

Versions, commits and publishing go through the global leyyo CLI (`npm i -g @leyyo/cli-runner`):
`leyyo commit "<message>"`, `leyyo bump`, `leyyo publish`.

Coding rules: [CONTRIBUTING.md](CONTRIBUTING.md). Status: [docs/STATUS.md](docs/STATUS.md).
