import { afterEach, describe, expect, it } from 'vitest';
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
  overridesOf,
  Registry,
  registry,
  resolveForward,
} from '@leyyo/core';

afterEach(() => {
  logger.$testReset();
});

const errorOf = (fn: () => unknown): unknown => {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return undefined;
};

describe('[26.1] overriding a library class', () => {
  it('[26.1.1] the container creates the overrider wherever the target is asked for', () => {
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
    expect(prices).toBeInstanceOf(MyPriceService);
    expect(prices.calculate(1.4)).toBe(2);
    expect(prices.currency).toBe('TRY');
    expect(container.get(Checkout).prices).toBe(prices);
    expect(container.get(Checkout).early).toBe(prices);
    expect(new PriceService().currency).toBe('EUR');
    expect(resolveForward(PriceService)).toBe(MyPriceService);
    expect(overridesOf().find((o) => o.target === PriceService)).toEqual({
      target: PriceService,
      overrider: MyPriceService,
      members: ['calculate', 'currency'],
    });
  });

  it('[26.1.2] @Overridable on the class allows every member; decorators of the target stay', () => {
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
    expect(new Container({ classes: [Mailer] }).get(Mailer).send()).toBe('fake');
    expect(registry.decoratorsOf(FakeMailer, { def: markDef }).map((e) => e.member)).toEqual([
      'send',
    ]);
  });

  it('[26.1.3] members that are not overridable, a class that does not extend, a second overrider', () => {
    class Locked {
      @Overridable() open(): number {
        return 1;
      }

      close(): number {
        return 0;
      }
    }
    const notOverridable = errorOf(() => {
      @Overrider(Locked)
      class Bad extends Locked {
        override close(): number {
          return 2;
        }
      }
      return Bad;
    });
    expect((notOverridable as DeveloperError).code).toBe('leyyo.core.override.not-overridable');
    const notExtending = errorOf(() => {
      @Overrider(Locked)
      class Other {
        open(): number {
          return 3;
        }
      }
      return Other;
    });
    expect((notExtending as DeveloperError).code).toBe('leyyo.core.override.not-extending');
    @Overrider(Locked)
    class First extends Locked {}
    expect(First).toBeDefined();
    const twice = errorOf(() => {
      @Overrider(Locked)
      class Second extends Locked {}
      return Second;
    });
    expect((twice as DeveloperError).code).toBe('leyyo.core.override.twice');
  });

  it('[26.1.4] the start logs the overrides and warns for an overrider that writes nothing', async () => {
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
    expect(overrides?.fields?.['overrides']).toContainEqual({
      target: 'Quiet',
      overrider: 'Same',
      members: [],
    });
    expect(lines.some((l) => l.level === 'warn' && l.fields?.['overrider'] === Same.name)).toBe(
      true,
    );
  });
});
