# Benchmark against NestJS

Measurements of Leyyo next to NestJS (todo common-78). Each part names its method and the script
that repeats it; the scripts and the full results live in leyyo/nest-vs-leyyo-mono, next to the
scenario comparisons.

## Footprint of a new application (2026-11-30)

A fresh `leyyo new` application against a fresh `nest new` hello world (`@nestjs/cli` 12.0.15),
nothing added, same npm, same Node.js 26.12.1 (`.nvmrc`), built with their own `npm run build`,
installed for production with `npm ci --omit=dev` and started the same way (`node dist/main.js`,
`NODE_ENV=production`); macOS arm64, Apple M3 Max. Time to the first answer: from the spawn to the
first 200 on the hello route (`GET /` for NestJS, `GET /hello` for Leyyo), median of 10 cold
starts.

| Measure                                 | Leyyo (`@leyyo/core` 2.0.136) | NestJS 12.6.3    |
| --------------------------------------- | ----------------------------- | ---------------- |
| Direct dependencies (prod + dev)        | 5 + 16                        | 6 + 16           |
| Packages installed, all                 | 197                           | 337              |
| Packages installed, production          | 29                            | 99               |
| `node_modules`, all                     | 164.5 MB                      | 140.3 MB         |
| `node_modules`, production              | 7.3 MB                        | 11.1 MB          |
| First 200 after start, median (min–max) | 148 ms (146–203)              | 209 ms (203–214) |
| RSS at the first 200                    | 116 MB                        | 118 MB           |

Measured again on 2026-11-30, after the shared test suites moved into the `-testing` packages (no
production package declares `vitest` any more) and `@leyyo/core` began to ship as bundled ES
modules (its import went from 63 ms to 25 ms).

Method, every start and the script: leyyo/nest-vs-leyyo-mono, `workspaces/footprint/README.md`
(`node workspaces/footprint/commands/footprint.cjs`).
