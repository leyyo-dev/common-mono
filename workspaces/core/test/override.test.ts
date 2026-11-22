import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import type { DeveloperError } from '@leyyo/core';
import {
  Container,
  Inject,
  inject,
  Injectable,
  Lifecycle,
  logger,
  Overridable,
  Overrider,
  Suppress,
  overridesOf,
  Registry,
  registry,
  resolveForward,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

afterEach(() => {
  logger.$testReset();
});

describe('overriding a library class', () => {
  test('[common-t870] the container creates the overrider wherever the target is asked for', () => {
    @Injectable()
    class PriceService {
      @Overridable() calculate(amount: number): number {
        return this.round(amount);
      }

      @Overridable() accessor currency = 'EUR';

      round(value: number): number {
        return Math.round(value);
      }
    }
    @Overrider(PriceService)
    class MyPriceService extends PriceService {
      override calculate(amount: number): number {
        return super.calculate(amount) * 2;
      }

      override accessor currency = 'TRY';

      extra(): string {
        return 'new';
      }
    }
    @Injectable()
    class Checkout {
      @Inject(PriceService) accessor prices!: PriceService;
      readonly early = inject(PriceService);
    }
    const container = new Container({ classes: [PriceService, Checkout] });
    const prices = container.get(PriceService);
    assert.ok(prices instanceof MyPriceService);
    assert.equal(prices.calculate(1.4), 2);
    assert.equal(prices.currency, 'TRY');
    assert.equal(container.get(Checkout).prices, prices);
    assert.equal(container.get(Checkout).early, prices);
    assert.equal(new PriceService().currency, 'EUR');
    assert.equal(resolveForward(PriceService), MyPriceService);
    testMatch.same(
      overridesOf().find((o) => o.target === PriceService),
      {
        target: PriceService,
        overrider: MyPriceService,
        members: ['calculate', 'currency'],
      },
    );
  });

  test('[common-t871] @Overridable on the class allows every member; decorators of the target stay', () => {
    const markDef = registry.define({ fqn: 'override-test.Mark', targets: ['method'] });
    const Mark = markDef.factory(() => markDef.decorate());
    @Overridable()
    @Injectable()
    class Mailer {
      @Mark() send(): string {
        return 'mail';
      }
    }
    @Overrider(Mailer)
    class FakeMailer extends Mailer {
      override send(): string {
        return 'fake';
      }
    }
    assert.equal(new Container({ classes: [Mailer] }).get(Mailer).send(), 'fake');
    testMatch.same(
      registry.decoratorsOf(FakeMailer, { def: markDef }).map((e) => e.member),
      ['send'],
    );
  });

  test('[common-t872] members that are not overridable, a class that does not extend, a second overrider', () => {
    class Locked {
      @Overridable() open(): number {
        return 1;
      }

      close(): number {
        return 0;
      }
    }
    const notOverridable = testTool.errorOf(() => {
      @Overrider(Locked)
      class Bad extends Locked {
        override close(): number {
          return 2;
        }
      }
      return Bad;
    });
    assert.equal((notOverridable as DeveloperError).code, 'leyyo.core.override.not-overridable');
    const notExtending = testTool.errorOf(() => {
      @Overrider(Locked)
      class Other {
        open(): number {
          return 3;
        }
      }
      return Other;
    });
    assert.equal((notExtending as DeveloperError).code, 'leyyo.core.override.not-extending');
    @Overrider(Locked)
    class First extends Locked {}
    assert.notEqual(First, undefined);
    const twice = testTool.errorOf(() => {
      @Overrider(Locked)
      class Second extends Locked {}
      return Second;
    });
    assert.equal((twice as DeveloperError).code, 'leyyo.core.override.twice');
  });

  test('[common-t873] the start logs the overrides and warns for an overrider that writes nothing', async () => {
    @Injectable()
    class Quiet {
      @Overridable() run(): number {
        return 1;
      }
    }
    @Overrider(Quiet)
    class Same extends Quiet {}
    const lines = logger.$testCapture();
    const lifecycle = new Lifecycle({
      container: new Container({ classes: [Quiet] }),
      registry: new Registry(),
    });
    await lifecycle.start();
    await lifecycle.stop();
    const overrides = lines.find((l) => l.message === 'overrides');
    testMatch.same(
      overrides?.fields?.['overrides'],
      testMatch.someOf([
        {
          target: 'Quiet',
          overrider: 'Same',
          members: [],
        },
      ]),
    );
    testMatch.like(
      lines.find(
        (l) =>
          l.error?.code === 'leyyo.core.override.empty' &&
          l.error.params?.['overrider'] === Same.name,
      ),
      {
        level: 'warn',
        error: { message: 'Same writes no member of Quiet', params: { overrider: Same.name } },
      },
    );
  });

  test('[common-t874] @Suppress on the overrider silences the empty-overrider warning', async () => {
    class Kept {
      @Overridable() run(): number {
        return 1;
      }
    }
    @Overrider(Kept)
    @Suppress('leyyo.core.override.empty', 'a placeholder for the next major')
    class KeptAsIs extends Kept {}
    const lines = logger.$testCapture();
    const lifecycle = new Lifecycle({
      container: new Container({ classes: [Kept] }),
      registry: new Registry(),
    });
    await lifecycle.start();
    await lifecycle.stop();
    assert.equal(
      lines.some(
        (l) =>
          l.error?.code === 'leyyo.core.override.empty' &&
          l.error.params?.['overrider'] === KeptAsIs.name,
      ),
      false,
    );
  });

  test("[common-t875] every injection gets the overrider, the package's own included (site card override)", () => {
    interface Order {
      readonly total: number;
    }
    /** The class of the pricing package. */
    @Injectable()
    class PriceService {
      @Overridable() calculate(order: Order): number {
        return this.round(order.total);
      }

      round(value: number): number {
        return Math.round(value * 100) / 100;
      }
    }
    /** A class of the same package that takes it. */
    @Injectable()
    class Invoice {
      @Inject(PriceService) accessor prices!: PriceService;
    }

    // leyyo-sample-start: common#7
    @Overrider(PriceService)
    class MyPriceService extends PriceService {
      override calculate(order: Order) {
        return super.calculate(order) * 1.2;
      }
    }
    // leyyo-sample-end

    const container = new Container({ classes: [PriceService, Invoice] });
    const prices = container.get(PriceService);
    assert.ok(prices instanceof MyPriceService);
    assert.equal(container.get(Invoice).prices, prices);
    assert.equal(prices.calculate({ total: 100 }), 120);
    assert.equal(prices.round(1.234), 1.23);
    testMatch.like(
      overridesOf().find((o) => o.target === PriceService),
      { overrider: MyPriceService, members: ['calculate'] },
    );
  });
});
