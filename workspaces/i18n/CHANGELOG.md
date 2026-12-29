# Changelog

## 2.0.72 (2026-12-29)

core: field rules kept per class, errors copy less, errorStatus on the call; i18n logs a missing text; todo: the items of 2026-12-29 closed

## 2.0.71 (2026-12-29)

The core is bundled again: an older leyyo doctor --fix had dropped the step (common-t2304), and check runs extract, files and lists again; todo: the guard against an older CLI (cli-1170), .leyyo-dist (cli-1171)

## 2.0.70 (2026-12-29)

The comparison repository is named vs-nest-mono; todo: the document mismatches the feature map found, the rows where NestJS stays ahead, the map's NestJS column to verify

## 2.0.69 (2026-12-28)

leyyo build and leyyo extract in place of the build chain (cli-1087); the text of @Transitions

## 2.0.68 (2026-12-28)

common-i18n needs the core with errorI18n

## 2.0.67 (2026-12-28)

errorI18n and i18n name the translated texts (i18n-150); one Timeout and Duration, LogContextReader, DefineEnumOptions, name-clashes check (common-2286); leyyo extract in the hints (cli-1087)

## 2.0.66 (2026-12-28)

the leyyo files stand in src/leyyo/ and names are FQN.of (fil.2); the system files are the ones every repository shares (tol.3.1); every lint rule of leyyo is on

## 2.0.65 (2026-12-26)

common-i18n: plural forms of a text by params.count (nvl-1033, common-t2257)

## 2.0.64 (2026-12-26)

core, common-i18n: a caller gets only the languages the application has texts in (nvl-1033, common-t2255, common-t2256)

## 2.0.59 (2026-12-13)

Add callLanguage.prefer, texts.show, HttpRequest.bodyStream and the isUnbounded context field mark

## 2.0.58 (2026-12-10)

common-i18n: texts.languageOf names the language a text comes from

## 2.0.57 (2026-12-07)

Raise the core floor of common-i18n to the editor protocol types

## 2.0.56 (2026-12-07)

Bound first connection opens, gate serve-stage activation, editor protocol types in core

- connections: CONNECTIONS_OPEN_TIMEOUT_MS bounds a shared first open (abort signal, closeLate for a late client); a host started again no longer waits for an open of the old host
- lifecycle: HookCall.isStartupComplete and activationOutcome, so readers take work only after the whole start succeeded
- editor: the protocol types live in @leyyo/core/editor; common-i18n takes them from there
- todo: platform catalog rows (server-505 to server-522)
