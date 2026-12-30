🟩 leyyo
🟩 hub
🟩 testing
🟩 stable

🟦 typescript

🟥 x-be-component
🟥 x-mr-child

Stability: stable — follows semantic versioning from 1.0.

# @leyyo/common-testing

The hub in memory, for tests. A service of Leyyo takes its settings from a central application over a
hook transport (`hub.use(transport)` of `@leyyo/core`); `MemoryHub` is that application, so a test
runs the whole conversation without a server. A dev dependency, never of production code; it needs
no test runner of its own.

```sh
npm install --save-dev @leyyo/common-testing
```

## Use

```ts
import { hub } from '@leyyo/core';
import { MemoryHub } from '@leyyo/common-testing';

const central = MemoryHub.create();
central.answer('config.values', () => ({
  version: 3,
  config: { 'shop.orders': { pageSize: 30 } },
}));
hub.use(central.transport());
await hub.start();

await central.publish('config.values-changed', {
  version: 4,
  config: { 'shop.orders': { pageSize: 50 } },
});
central.sent; // what the service told: [{ channel: 'config.declared', data, service }, ...]
```

The same transport serves every hook of the platform: `audit.hook(central.transport())`,
`brokers.hook(...)`, `sourceHooks.hook(...)`.

| Member                           | What                                                                                                      |
| -------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `transport(service?)`            | a transport of a new instance (a pod) of `service`                                                        |
| `answer(channel, (data) => ...)` | answers the requests of a channel; an error it throws reaches the asker as over a real transport          |
| `publish(channel, data)`         | to every `broadcast` listener and, in turn, to one `shared` listener per service; answers how many got it |
| `hold()`, `release('reversed')`  | messages that come late, or in the opposite order                                                         |
| `isDown`                         | `true`: nobody reaches the hub                                                                            |
| `sent`, `asked`, `consumed`      | what the services sent and asked, and the channels listened to with their mode                            |

## What it is true to

- What crosses is copied through JSON: a `Date` arrives as a text, `undefined` not at all.
- A request nobody answers fails at once (`leyyo.common.testing.not-answered`), where a real transport
  waits until its time limit.
- It signs nothing: publish what `hubSigning.sign(channel, data, keys)` makes. A message published
  twice is a repeated one.
- It does not stand for a real server: connections, permissions and message sizes need a test against
  one.

`hub` of `@leyyo/core` is one per process, so several pods in one test are several transports, not
several hubs.

`testTool.transport()` of `@leyyo/core/testing` is the smaller tool: it only notes what is sent.
