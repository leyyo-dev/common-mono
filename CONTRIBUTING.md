# Contributing

Leyyo monorepo. Every sub-project lives in `workspaces/` and is listed in the root `workspaces` field in build order: `workspaces/core` (`@leyyo/core`), the provider packages (`workspaces/log-ecs`, `@leyyo/log-ecs`; one workspace per provider, named after its package: `workspaces/log-pino`, `workspaces/server-node`; the other HTTP server providers live in leyyo/server-mono), `workspaces/server` (`@leyyo/server`: the HTTP contract and the server) and `workspaces/playground` (`@leyyo/playground`, private).
Every package is for Node.js only (the leyyo `web` rule): front ends share only types with the backend and never run this code, so nothing here is kept browser-safe.
Workspaces refer to each other with `"*"`. `commands/` holds shared scripts copied verbatim; never edit them.
`components/`, `look/` and `projects/` hold legacy Leyyo code: reference only, excluded from tooling, never modified.

## Language

- Code, comments, identifiers, commit messages and docs inside the repo are written in English.
- Every exported function, class, method, type and constant has a JSDoc comment that explains what it does and why; non-obvious parameters, return values and thrown errors are documented too.

## Environment

- Node: `.nvmrc` (26). Pure ESM (`"type": "module"`), npm as the package manager (the lock file is committed).
- TypeScript 6.0 (typescript-eslint does not support TS 7 yet). `target: ES2025`.

## Decorators

- Standard TC39 decorators only. `experimentalDecorators` and `emitDecoratorMetadata` are never enabled; `reflect-metadata` is not used.
- `target` is never ESNext: Node does not run decorators natively, so TypeScript must transform them.
- Metadata lives on `context.metadata`. The `@leyyo/core` entry point loads the `Symbol.metadata` polyfill as its first import; code that uses decorators imports `@leyyo/core` first.
- Fields whose assignments must be intercepted are declared with `accessor`.
- Every decorator is defined through the registry (`registry.define(...)`), never as a bare function.

## Code

- `.ts` extension in relative imports: `import { x } from './x.ts'`.
- Type imports use `import type`.
- Full strictness: `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` etc. are on.
- `any` is banned; unknown values are taken as `unknown` and narrowed.
- Errors thrown by the platform are `BaseError` subclasses with a stable `code` (e.g. `leyyo.core.decorator.repeated`).
- Never cache an FQN or a class name derived from it; read it with `getFqn`/`nameOf` where it is needed. FQNs are assigned at definition (`@Fqn`); a target whose FQN was read as missing cannot get one later (`leyyo.core.fqn.read-before-set`). Diagnostics that must not record the read use `peekFqn`.
- Every project defines its FQN prefix once, in `src/fqn.ts`: `export const FQN = defineFqnScope('com.company.project')`, and never exports it from the package. FQNs are built from it (`FQN.of('UserService')`, `FQN.sub('orders')`, `@Fqn(FQN)` for a class, which adds the class name); prefixes are not typed by hand.
- Projects and packages are referred to by their full name `{org}/{name}`, without `@` (e.g. `leyyo/core`, `samet-it/error-common`), in comments, docs, commit messages and conversation; never by a bare name such as `core`. Only where npm requires it (`package.json` `name`/dependencies, `import` specifiers) the scoped form `@leyyo/core` is used.
- What runs the application or does a local job for it is a provider (the leyyo `prv` rule): `<Tech>Provider.create(name?).<tech>({ ...library options }).<area>({ ...leyyo options }).attach()`: constructors are protected, `create` returns a setup object (`<Tech>Setup`, only setup methods, each called once, and `attach()`), `attach()` returns the provider (only what runs; no setup methods); one provider per area unless the area holds several by name (some with a default), each area an abstract `<Area>Provider` extending the core's `Provider` (`area`, `tech`, `name`, `native`) with its `<Area>Setup`, defined once with `provider.defineArea`; a setup never attached stops the start; one package per provider (`@leyyo/<prefix>-<tech>`: `log-`, `server-`) alone installs and re-exports its library; shutdown work goes on the lifecycle. `provider.get(Class, name?)` reads it, `provider.report()` / `print()` show what is plugged in. Leyyo's areas: `log-writer`, `log-schema`, `http-server`, `ws`, `api-doc`. Remote systems (databases, caches, brokers...) are not providers.
- Packages import each other by package name (`@leyyo/core`). In development they resolve to source through the `@leyyo/source` condition, in builds to `dist/`.

## Tests

- Vitest; tests live in each package's `test/` folder as `*.test.ts`. `describe`/`it`/`expect` are imported explicitly.
- Test names carry a hierarchical id, e.g. `[1.4.2] rejects a decorator on a wrong target`.
- Vitest transforms `.ts` files with esbuild (`vitest.config.ts`); Vite's default transformer does not handle TC39 decorators.
- `npm run test:dist` tests the built `dist/` output (after `npm run build`).
- Test runs are quiet: console output shows only for failing tests, and test workers write nothing to stdout (`vitest.setup.ts`), where the default log writer goes. A test of a writer gives it a stream of its own.

## Before committing

`npm run check` must pass (typecheck, lint, format check, knip, tests).

Every commit raises the version, the same in every workspace: run `npm run version:bump` (or set a bigger step by hand in every workspace's `package.json`). The pre-commit hook refuses a commit whose version is not greater than the one in `HEAD`.
