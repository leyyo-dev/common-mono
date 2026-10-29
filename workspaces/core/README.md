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
