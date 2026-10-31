<!-- prettier-ignore-start -->
<!-- banner:start -->
```text
 ░███████  ░███████ ░██░████░███████
░██    ░██░██    ░██░███   ░██    ░██
░██       ░██    ░██░██    ░█████████
░██    ░██░██    ░██░██    ░██
 ░███████  ░███████ ░██     ░███████
```
<!-- banner:end -->
<!-- prettier-ignore-end -->

🟩 leyyo
🟩 decorators
🟩 dependency-injection
🟩 lifecycle
🟩 dto
🟩 validation
🟩 config

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

# @leyyo/core

The core of the Leyyo platform, for Node.js: decorator registry and FQNs, type system, DI and lifecycle, catalog and lazy units, DTOs and the input pipeline, handlers and middleware, security checks, config and OTA, the async local storage context (`asl`, `defineAslRules`), config sources (`envSource`, `fileSource`), system values (`systemInfo`) and logging to stdout. Importing it plugs the context in, installs files and the environment as the default config sources and makes stdout the default log writer.

```bash
npm install @leyyo/core
```

Import `@leyyo/core` before any code that uses decorators: it loads the `Symbol.metadata` polyfill.

## Overriding a library class

A library marks what an application may write again with `@Overridable()`: methods, getters and
setters, and `accessor` fields for values (on the class, every public member). The application
writes a subclass with `@Overrider`; the container, `inject` and the registry then use it wherever
the library class is asked for.

```ts
@Injectable()
export class PriceService {
  @Overridable() calculate(order: Order): number { ... }
  @Overridable() accessor currency = 'EUR';
}

@Overrider(PriceService)
class MyPriceService extends PriceService {
  override calculate(order: Order): number {
    return super.calculate(order) * 1.2;
  }
  override accessor currency = 'TRY';
}
```

- It is a subclass, so `this`, `super` and the library's own calls between its methods work as
  usual; a method the library binds in its constructor binds the overriding one.
- Import the overrider before the container creates the library class, i.e. at startup; a
  singleton created earlier stays as it was. A hand-written `new PriceService()` makes the
  original.
- The overrider cannot reach the library's JavaScript private members (`#cache`); a library keeps
  what overriders need in `_` members.
- Plain fields cannot be marked (use `accessor`); static members are not covered.

## The language of a call

`callLanguage` holds the language of the running call; a caller middleware sets it from
`Accept-Language` (`callLanguage.set('tr-TR')`), everything else reads `callLanguage.value`, which
falls back to the default (`en`, or `callLanguage.setDefault('tr')` at startup). It lives in the
context as `leyyo.core.Call.language`.

`errorTexts` is the process's error text source: set it once (`errorTexts.use(source)`, e.g. a
`MapErrorTextSource`), and `errorTexts.localize(error)` answers the error's message in the call's
language, or its own message when there is no text.
