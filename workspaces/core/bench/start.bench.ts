import { describe, test } from 'vitest';
import { compileHandler, Container, Provider, ProviderSetup } from '@leyyo/core';
import { defineHosts, MEMBERS } from './fixtures/shop.ts';

/** How many hosts a round decorates; five handlers each. */
const HOSTS = 20;

abstract class BenchAreaProvider extends Provider<undefined> {
  readonly area = 'core-bench';
}

class BenchProvider extends BenchAreaProvider {
  readonly native = undefined;

  static create(name?: string): ProviderSetup<BenchProvider> {
    return new ProviderSetup(name, (_o, n) => new BenchProvider(n));
  }

  protected constructor(name?: string) {
    super('bench', name);
  }
}

describe(`what a handler costs at start: ${String(HOSTS)} hosts of five handlers and their DTOs`, () => {
  test('start', async ({ bench }) => {
    await bench.compare(
      bench('decorate', () => {
        defineHosts(HOSTS);
      }),
      bench('decorate and compileHandler', () => {
        const hosts = defineHosts(HOSTS);
        const container = new Container({ classes: hosts });
        for (const host of hosts) {
          for (const member of MEMBERS) {
            compileHandler(host, member, { container });
          }
        }
      }),
      bench('decorate, compileHandler and warm (the input and output types)', () => {
        const hosts = defineHosts(HOSTS);
        const container = new Container({ classes: hosts });
        for (const host of hosts) {
          for (const member of MEMBERS) {
            compileHandler(host, member, { container }).warm();
          }
        }
      }),
    );
  });

  test('a provider setup', async ({ bench }) => {
    await bench.compare(
      bench('create() of a provider (the attach guard finds its caller)', () => {
        BenchProvider.create('bench');
      }),
      bench('the text of a stack, read once (what the guard read until 2026-12-23)', () => {
        const holder: { stack?: string } = {};
        Error.captureStackTrace(holder);
        return holder.stack;
      }),
    );
  });
});
