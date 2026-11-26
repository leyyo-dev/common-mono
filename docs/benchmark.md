# Benchmark against NestJS

Measurements of Leyyo next to NestJS (todo common-78). Each part names its method and the script
that repeats it; the scripts and the full results live in leyyo/nest-vs-leyyo-mono, next to the
scenario comparisons.

## Footprint of a new application (2026-11-27)

A fresh `leyyo new` application against a fresh `nest new` hello world (`@nestjs/cli` 12.0.15),
nothing added, same npm, same Node.js 26.13.0 (`.nvmrc`), built with their own `npm run build`,
installed for production with `npm ci --omit=dev` and started the same way (`node dist/main.js`,
`NODE_ENV=production`); macOS arm64, Apple M3 Max. Time to the first answer: from the spawn to the
first 200 on the hello route (`GET /` for NestJS, `GET /hello` for Leyyo), median of 10 cold
starts.

| Measure                                 | Leyyo (`@leyyo/core` 2.0.106) | NestJS 12.6.3    |
| --------------------------------------- | ----------------------------- | ---------------- |
| Direct dependencies (prod + dev)        | 5 + 16                        | 6 + 16           |
| Packages installed, all                 | 197                           | 337              |
| Packages installed, production          | 78 (29 without the leak \*)   | 99               |
| `node_modules`, all                     | 163.5 MB                      | 140.0 MB         |
| `node_modules`, production              | 69.9 MB (7.5 MB without \*)   | 11.1 MB          |
| First 200 after start, median (min–max) | 196 ms (194–198)              | 233 ms (228–240) |
| RSS at the first 200                    | 95 MB                         | 99 MB            |

\* `@leyyo/server` declares `vitest` as an optional peer dependency, so npm keeps vitest, vite,
rolldown, esbuild and lightningcss (about 62 MB, 49 packages) in the production install of every
application that tests with Vitest.

Method, every start and the script: leyyo/nest-vs-leyyo-mono, `workspaces/footprint/README.md`
(`node workspaces/footprint/commands/footprint.cjs`).
