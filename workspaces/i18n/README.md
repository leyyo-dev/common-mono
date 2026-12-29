<!-- prettier-ignore-start -->
<!-- banner:start -->
```text
 ░███████  ░███████ ░█████████████ ░█████████████  ░███████ ░████████
░██    ░██░██    ░██░██   ░██   ░██░██   ░██   ░██░██    ░██░██    ░██
░██       ░██    ░██░██   ░██   ░██░██   ░██   ░██░██    ░██░██    ░██
░██    ░██░██    ░██░██   ░██   ░██░██   ░██   ░██░██    ░██░██    ░██
 ░███████  ░███████ ░██   ░██   ░██░██   ░██   ░██ ░███████ ░██    ░██

░██  ░██  ░██████
   ░████ ░██   ░██
░██  ░██ ░██   ░██░████████
░██  ░██  ░██████ ░██    ░██
░██  ░██ ░██   ░██░██    ░██
░██  ░██ ░██   ░██░██    ░██
░██░██████░██████ ░██    ░██
```
<!-- banner:end -->
<!-- prettier-ignore-end -->

🟩 leyyo
🟩 i18n
🟩 texts
🟩 translation
🟩 stable

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

Stability: stable — follows semantic versioning from 1.0.

# @leyyo/common-i18n

The texts of the Leyyo platform for Node.js (the leyyo `txt` rule). Every package ships its texts
in `src/assets/i18n/{language}.json`; the build copies them to `dist/assets/i18n/`. They are read in
layers, a later one wins: the packages in the order they registered, the application's own
`assets/i18n`, text servers, OTA.

```json
{
  "leyyo.entity.OnDelete": { "keep": "Keep", "mark": "Mark as deleted" },
  "leyyo.entity.error": { "RecordNotFoundError": "{{entity}} {{id}} was not found" }
}
```

A package gives the URL of its guard file when it registers, so its `assets` folder is found:

```ts
import { packageGuard } from '@leyyo/core';

packageGuard.register('@leyyo/entity', import.meta.url);
```

Reading:

```ts
import { i18n } from '@leyyo/common-i18n';

i18n.find('leyyo.entity.OnDelete', 'mark'); // in the locale of the call (callLanguage.locale)
i18n.find('leyyo.entity.OnDelete', 'mark#hint', { language: 'tr' }); // a variation, never the plain text
i18n.find('leyyo.entity.error', 'RecordNotFoundError', { params: { entity: 'order', id: 7 } });
```

- A language falls back to its base language (`tr-TR` → `tr`), nothing further, unless a fallback
  chain is set: `i18n.useFallback((language) => [...])` gives the languages to look in, best
  first. `@leyyo/i18n-locale` of leyyo/i18n-mono sets it for regions, scripts and custom locales
  (`pt-BR-x-legal` → `pt-BR` → `pt` → the default language); their texts are files of their own,
  `assets/i18n/pt-BR.json`, holding only what differs.
- Below a root, objects group keys: an entity's `{ "meta": { "title": "Order" } }` is the key
  `meta.title`. `i18n.entries(root)` lists every text of a root, each from the best language of the chain.
  `i18n.languageOf(root, key)` names the language of the chain whose text `find` gives (`en` for a
  Turkish caller when only English has it), so a caller can tell a missing translation (common-t1797).
- `i18n.show(root, key)` is for a text that goes to a person (the subject of a mail, a label; the
  `t` helper of `@leyyo/template`): `find`'s text, else the key itself, and a warning once per text
  and language of the process when the language asked for has no text of its own (`a text is
missing in the language of the call`, with `root`, `key`, `language` and `shownIn`;
  common-t1912), so nothing goes out untranslated without a line in the logs. `find` stays quiet: it
  is for a text that may be missing (template-85).
- Importing the package makes it the error text source of leyyo/core (`errorI18n`), unless the
  application set another one: an error class `leyyo.entity.RecordNotFoundError` is written with the
  text `RecordNotFoundError` of the root `leyyo.entity.error`. An error told in another language
  than the call's is warned about as `show` warns, once per text and language: its text is found in
  another language of the chain (`shownIn`), or a file has it but no language of the chain does (the
  message of the class is told then; common-t2133). An error whose text is in no file is told with the message of its class and warned about
  the same way (common-t2307), unless the caller's language is English or the application has no
  texts of its own.
- `i18n.watch()` reads the files again when one changes (a Kubernetes ConfigMap update);
  `i18n.useRemote(source)` and `i18n.loadRemote()` add a text server; `i18n.ota.apply(language,
entries, { actor })` changes texts while running.

## Plurals

A number in `params.count` picks the plural form of a text: `key#one`, `key#few`, `key#many`, ...
by `Intl.PluralRules` of the language, else `key#other`, else the key itself (nvl-1033,
common-t2257). `find` and `show` both pick it, before the fallback chain is walked, so a language
without its own forms falls back as any text does.

```json
{ "velo.shop.Stock": { "left#one": "{{count}} bike left", "left#other": "{{count}} bikes left" } }
```

```ts
i18n.show('velo.shop.Stock', 'left', { params: { count: 5 } }); // '5 bikes left'
```

A text without forms takes `count` as any param. Turkish needs only `#other`; Polish takes `#one`,
`#few`, `#many` and `#other`. The `t` helper of `@leyyo/template` picks the form the
same way, by the `count` among its params.

## The languages a caller gets

With text files of its own (`assets/i18n/*.json` of the application), the application serves their
languages, those of its remote texts and of the texts changed while running, and the default
language: the default language policy of `@leyyo/core` gives a caller (`Accept-Language`) only
these (`languagePolicy.limitDefault`). A caller asking for another language gets the default
language, with its texts, its formats and its `Content-Language`, as nestjs-i18n answers it
(nvl-1033, common-t2256). Without files of its own (a package's files only) every ISO 639-1
language is taken, as before. A tag set by code or config (`callLanguage.set`, `setDefault`) and a
policy of `@leyyo/i18n-locale` are not limited.

## Editor features (`@leyyo/common-i18n/editor`)

`@leyyo/cli-ts`, the TypeScript plugin of the leyyo CLI, loads `@leyyo/common-i18n/editor` through
`"leyyo": { "editor" }` of this package.json. It reads the text files, never the runtime texts (common-t1175, common-t1178).

| What                    | Where                                                                                                                                                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| completion              | `i18n.find('…', '…')` and `i18n.entries('…')` (`i18n` of this package, under any local name): the roots, then the keys of the root (`property.title` for nested ones), from `src/assets/i18n/en.json` and the `en.json` of the dependencies |
| `leyyo.i18n.error-text` | an exported error class (below `BaseError` of `@leyyo/core`, not a developer error) with an FQN has no text in `src/assets/i18n/en.json` under `<package FQN>.error` (`txt.1.2`, `txt.1.5`); fix: insert it                                 |

The fix writes the message of `@ErrorDef` (else `defMessage`, else the words of the class name:
`OutOfStockError` → `Out of stock`), in the order of the keys when they are sorted, indented like
the file; a missing root or file is created. A key that is not in the files is not warned about,
since a text server may bring it (`txt.1.8`).
