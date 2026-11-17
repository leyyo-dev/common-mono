# Use cases

The reasons behind features, written down when they were decided, so the examples, the tutorials
and the getting-started guide (Phase 6 of `todo.md`) can tell the story behind each API. One
section per feature: the situation, what Leyyo offers, and why it is shaped this way.

## Company-wide config values in code: `config.preset` (2026-11-17)

**Situation.** Some companies give a few settings the same value in every project: the header
their gateway writes, the address range of their proxies, a time zone. Normally each one is an
environment variable, so every project and every deployment has to repeat it, and a forgotten one
breaks only that project.

**What Leyyo offers.** The company writes a small library of its own that calls `config.preset`
once, and every project installs it:

```ts
// @acme/leyyo-defaults
import { config } from '@leyyo/core';

config.preset({ CALLER_GATEWAY_HEADER: 'X-Caller-Info' });
config.preset({ CALLER_GATEWAY_TRUSTED_PROXIES: '10.0.12.0/24' }, { isFixed: true });
```

**Why it is shaped this way.**

- The values are written as the environment would give them (`'20'`, `'on'`,
  `'10.0.12.0/24;loopback'`) and checked the same way, so a preset is exactly "the static value of
  this env variable", nothing new to learn. A wrong value fails the load; a key that no field reads
  is a warning (a typo).
- By default a preset stands under the environment and the files: it is the company's default,
  and one deployment can still change it. With `isFixed` it stands over them, for values a
  deployment must not change; only a config package (a config server) wins over a fixed preset.
- `config` is one engine per process and every key belongs to exactly one section (a second
  section with the same prefix or key is refused), so a preset key names one field whichever
  package calls it; there is no question of which schema the value belongs to.
- The name: the user asked for something like `enrichConfig`; it became `preset` because the core
  already has `enricher` as a kind of middleware (it writes into the context of a call), and
  "the company's presets" says what the values are.

## A gateway that sends the caller under another header (2026-11-17)

**Situation.** `@leyyo/caller-gateway` reads the caller that the gateway resolved from the
`Caller` header. A company using another gateway may send it as `X-Caller-Info`, in another
shape.

**What Leyyo offers.** The header name is a setting: `CALLER_GATEWAY_HEADER` in the environment,
`callerGateway.settings.configure({ header: 'X-Caller-Info' })` in code, or a company-wide
`config.preset` (above). `callerGateway.useFormat(...)` reads a payload of another shape.

**Why.** The application never takes the caller from a header a client could set: only the
configured gateway header is read, and only from trusted proxies. Renaming the header changes
where the gateway's value is read, not who may write it.

## Formats instead of the built-ins `text` and `integer` (2026-11-15, done 2026-11-17)

**Situation.** `@Field('text')` and `@Field('integer')` were built-in names of the core. They took
no options, could not be written as TypeScript types, and `text` read like the DOM's `Text`.

**What Leyyo offers.** The formats `leyyo.core.PlainText` and `leyyo.core.Integer`, written in
TypeScript as `PlainText<{ max: 200 }>` and `Integer<{ min: 18 }>` (`@leyyo/rule-types`), with
their options checked. `leyyo codemod formats` rewrote every repository.

**Why.** The type is written once, in TypeScript, and the same name works in `@Field`, in
`types.json` and in the front end's types; the full reasoning (naming, clashes with globals, safe
integers) is in `type-reflection.md`.
