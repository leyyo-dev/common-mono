import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  BaseError,
  Container,
  Deprecated,
  deprecations,
  Dto,
  Field,
  Fqn,
  Injectable,
  logger,
  parseInput,
  registry,
  testResets,
  type LogRecord,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

afterEach(async () => {
  await testResets.$testRun();
});

@Fqn('deprecated.test.PriceService')
@Injectable()
class PriceService {
  @Deprecated({ since: '2.4', removeIn: '3.0', use: 'deprecated.test.PriceService.quote' })
  price(amount: number): number {
    return this.quote(amount);
  }

  @Deprecated({ since: '2.4', removeIn: '3.0' })
  get rate(): number {
    return this.quote(1);
  }

  quote(amount: number): number {
    return amount * 2;
  }
}

@Fqn('deprecated.test.OldPriceService')
@Deprecated({ since: '2.5', removeIn: '3.0', use: 'deprecated.test.PriceService' })
@Injectable()
class OldPriceService {}

@Fqn('deprecated.test.LockedError')
@Deprecated({ since: '2.6.1', removeIn: '3.0', use: 'deprecated.test.OrderLockedError' })
class LockedError extends BaseError {}

@Fqn('deprecated.test.OrderInput')
@Dto()
class OrderInput {
  @Field('leyyo.core.PlainText')
  name!: string;

  @Deprecated({ since: '2.4', removeIn: '3.0', use: 'name' })
  @Field('leyyo.core.PlainText | undefined')
  title: string | undefined;
}

/** The deprecation warnings logged so far, once they are written. */
async function warningsOf(lines: LogRecord[], count: number): Promise<LogRecord[]> {
  return testTool.until(() => {
    const found = lines.filter(
      (l) => l.level === 'warn' && l.error?.params?.['since'] !== undefined,
    );
    return found.length >= count ? found : undefined;
  });
}

describe('@Deprecated', () => {
  test('[common-t1546] a call of a method or getter, an instance made by the container, an error of the class and a field an input carries are warned about once each, naming the replacement; deprecations lists them by FQN', async () => {
    const lines = logger.$testCapture();
    const service = new PriceService();
    assert.equal(service.price(2), 4);
    assert.equal(service.price(3), 6);
    assert.equal(service.rate, 2);
    new Container({ classes: [OldPriceService] }).get(OldPriceService);
    assert.equal(new LockedError().name, 'LockedError');
    testMatch.same(parseInput({ name: 'a', title: 'b' }, OrderInput), { name: 'a', title: 'b' });
    parseInput({ name: 'c' }, OrderInput);
    const warnings = await warningsOf(lines, 5);
    await testTool.settle(10);
    const messages = lines
      .filter((l) => l.error?.params?.['since'] !== undefined)
      .map((l) => l.error?.message)
      .sort();
    testMatch.same(messages, [
      'deprecated.test.LockedError is deprecated since 2.6.1 and removed in 3.0; use deprecated.test.OrderLockedError',
      'deprecated.test.OldPriceService is deprecated since 2.5 and removed in 3.0; use deprecated.test.PriceService',
      'deprecated.test.OrderInput.title is deprecated since 2.4 and removed in 3.0; use name',
      'deprecated.test.PriceService.price is deprecated since 2.4 and removed in 3.0; use deprecated.test.PriceService.quote',
      'deprecated.test.PriceService.rate is deprecated since 2.4 and removed in 3.0',
    ]);
    testMatch.like(
      warnings.find((w) => w.error?.params?.['name'] === 'deprecated.test.PriceService.price')
        ?.error,
      {
        name: 'DeveloperWarning',
        params: { removeIn: '3.0', use: 'deprecated.test.PriceService.quote' },
      },
    );

    testMatch.same(
      deprecations
        .list()
        .filter((d) => d.fqn.startsWith('deprecated.test.'))
        .map((d) => [d.fqn, d.kind, d.since, d.removeIn, d.use])
        .sort(),
      [
        [
          'deprecated.test.LockedError',
          'class',
          '2.6.1',
          '3.0',
          'deprecated.test.OrderLockedError',
        ],
        ['deprecated.test.OldPriceService', 'class', '2.5', '3.0', 'deprecated.test.PriceService'],
        ['deprecated.test.OrderInput.title', 'field', '2.4', '3.0', 'name'],
        [
          'deprecated.test.PriceService.price',
          'method',
          '2.4',
          '3.0',
          'deprecated.test.PriceService.quote',
        ],
        ['deprecated.test.PriceService.rate', 'getter', '2.4', '3.0', undefined],
      ],
    );
    testMatch.like(deprecations.of(OrderInput, 'title'), { since: '2.4' });
    assert.equal(deprecations.of(PriceService), undefined);
    // A subclass of a deprecated class is not deprecated itself.
    class NewLockedError extends LockedError {}
    assert.equal(deprecations.of(NewLockedError), undefined);
  });

  test('[common-t1956] a member of a plain class is listed once an instance of the class is made', () => {
    class PlainReport {
      @Deprecated({ since: '2.7', removeIn: '3.0', use: 'render' })
      print(): string {
        return 'old';
      }

      render(): string {
        return 'new';
      }
    }
    class NeverMadeReport {
      @Deprecated({ since: '2.7', removeIn: '3.0' })
      print(): string {
        return 'old';
      }
    }
    const listed = (): readonly string[] =>
      deprecations
        .list()
        .map((d) => d.fqn)
        .filter((fqn) => fqn.endsWith('Report.print'));
    testMatch.same(listed(), []);
    assert.equal(new PlainReport().render(), 'new');
    testMatch.same(listed(), ['PlainReport.print']);
    assert.equal(NeverMadeReport.name, 'NeverMadeReport');
  });

  test('[common-t1694] the warning of a use is written as deferred work; the use returns before it', async () => {
    @Fqn('deprecated.test.LazyWarned')
    class LazyWarned {
      @Deprecated({ since: '2.4', removeIn: '3.0' })
      run(): number {
        return 1;
      }
    }
    const lines = logger.$testCapture();
    assert.equal(new LazyWarned().run(), 1);
    assert.equal(lines.filter((l) => l.error?.params?.['since'] !== undefined).length, 0);
    const warnings = await warningsOf(lines, 1);
    testMatch.like(warnings[0]?.error, { params: { name: 'deprecated.test.LazyWarned.run' } });
  });

  test('[common-t1693] @Deprecated goes on a target once; a second one on the same target is refused', () => {
    assert.equal(
      testTool.codeOf(() => {
        @Deprecated({ since: '2.0', removeIn: '3.0' })
        @Deprecated({ since: '2.1', removeIn: '3.0' })
        class Twice {}
        // Held at the import, thrown by the start's check (nvl-1021).
        registry.check();
        return Twice;
      }),
      'leyyo.core.decorator.repeated',
    );
    assert.equal(
      testTool.codeOf(() => {
        class Member {
          @Deprecated({ since: '2.0', removeIn: '3.0' })
          @Deprecated({ since: '2.1', removeIn: '3.0' })
          run(): number {
            return 1;
          }
        }
        registry.check();
        return Member;
      }),
      'leyyo.core.decorator.repeated',
    );
  });

  test('[common-t1547] refuses a version that is not major.minor[.patch], a removal not after the deprecation, an empty use and a private member', () => {
    const codeOfClass = (define: () => unknown): string | undefined => testTool.codeOf(define);
    assert.equal(
      codeOfClass(() => {
        @Deprecated({ since: 'v2', removeIn: '3.0' })
        class A {}
        return A;
      }),
      'leyyo.core.deprecated.invalid-version',
    );
    assert.equal(
      codeOfClass(() => {
        @Deprecated({ since: '3.0', removeIn: '3.0.0' })
        class B {}
        return B;
      }),
      'leyyo.core.deprecated.removal-not-after',
    );
    assert.equal(
      codeOfClass(() => {
        @Deprecated({ since: '2.10', removeIn: '2.9' })
        class C {}
        return C;
      }),
      'leyyo.core.deprecated.removal-not-after',
    );
    assert.equal(
      codeOfClass(() => {
        @Deprecated({ since: '2.0', removeIn: '3.0', use: ' ' })
        class D {}
        return D;
      }),
      'leyyo.core.deprecated.empty-use',
    );
    assert.equal(
      codeOfClass(() => {
        class E {
          @Deprecated({ since: '2.0', removeIn: '3.0' })
          #run(): number {
            return 1;
          }
          go(): number {
            return this.#run();
          }
        }
        return E;
      }),
      'leyyo.core.deprecated.private-member',
    );
  });

  test('[common-t1551] the days deprecatedAt and sunset are kept for of and list and become the Deprecation, Sunset and Link headers of a route; without days no header goes', () => {
    @Fqn('deprecated.test.OrdersV1')
    @Injectable()
    class OrdersV1 {
      @Deprecated({
        since: '2.4',
        removeIn: '3.0',
        use: '/v2/orders',
        deprecatedAt: '2026-12-01',
        sunset: '2027-06-01',
      })
      list(): number {
        return 1;
      }

      @Deprecated({ since: '2.4', removeIn: '3.0', use: 'OrdersV2.find', sunset: '2027-06-01' })
      find(): number {
        return 2;
      }
    }
    const options = deprecations.of(OrdersV1, 'list');
    testMatch.like(options, { deprecatedAt: '2026-12-01', sunset: '2027-06-01' });
    testMatch.like(
      deprecations.list().find((d) => d.fqn === 'deprecated.test.OrdersV1.list'),
      { kind: 'method', deprecatedAt: '2026-12-01', sunset: '2027-06-01', use: '/v2/orders' },
    );
    assert.ok(options !== undefined);
    testMatch.same(deprecations.toHeaders(options), {
      Deprecation: `@${String(Date.UTC(2026, 11, 1) / 1000)}`,
      Sunset: 'Tue, 01 Jun 2027 00:00:00 GMT',
      Link: '</v2/orders>; rel="successor-version"',
    });
    // A name is no address: no Link; only the day given becomes a header.
    const find = deprecations.of(OrdersV1, 'find');
    assert.ok(find !== undefined);
    testMatch.same(deprecations.toHeaders(find), { Sunset: 'Tue, 01 Jun 2027 00:00:00 GMT' });
    testMatch.same(
      deprecations.toHeaders({ since: '2.4', removeIn: '3.0', use: '/v2/orders' }),
      {},
    );
    assert.equal(
      deprecations.list().find((d) => d.fqn === 'deprecated.test.PriceService.rate')?.sunset,
      undefined,
    );
  });

  test('[common-t1645] details is sent as a Link with rel="deprecation", next to the successor', () => {
    testMatch.same(
      deprecations.toHeaders({
        since: '2.4',
        removeIn: '3.0',
        use: '/v2/orders',
        deprecatedAt: '2026-12-01',
        details: 'https://example.com/docs/orders-v1',
      }),
      {
        Deprecation: `@${String(Date.UTC(2026, 11, 1) / 1000)}`,
        Link: '</v2/orders>; rel="successor-version", <https://example.com/docs/orders-v1>; rel="deprecation"; type="text/html"',
      },
    );
    testMatch.same(
      deprecations.toHeaders({
        since: '2.4',
        removeIn: '3.0',
        sunset: '2027-06-01',
        details: '/docs/orders-v1',
      }),
      {
        Sunset: 'Tue, 01 Jun 2027 00:00:00 GMT',
        Link: '</docs/orders-v1>; rel="deprecation"; type="text/html"',
      },
    );
    for (const details of ['http://example.com/x', 'docs/x', '/a b', '/a>']) {
      assert.equal(
        testTool.codeOf(() => {
          @Deprecated({ since: '2.0', removeIn: '3.0', details })
          class A {}
          return A;
        }),
        'leyyo.core.deprecated.invalid-details',
        details,
      );
    }
  });

  test('[common-t1552] refuses a day that is not YYYY-MM-DD or not on the calendar, and a sunset not after deprecatedAt', () => {
    const codeOfClass = (define: () => unknown): string | undefined => testTool.codeOf(define);
    for (const day of ['2026-1-01', '01.12.2026', '2026-02-30', '2026-13-01']) {
      assert.equal(
        codeOfClass(() => {
          @Deprecated({ since: '2.0', removeIn: '3.0', deprecatedAt: day })
          class A {}
          return A;
        }),
        'leyyo.core.deprecated.invalid-date',
        day,
      );
    }
    assert.equal(
      codeOfClass(() => {
        @Deprecated({ since: '2.0', removeIn: '3.0', sunset: 'tomorrow' })
        class B {}
        return B;
      }),
      'leyyo.core.deprecated.invalid-date',
    );
    for (const sunset of ['2026-12-01', '2026-11-30']) {
      assert.equal(
        codeOfClass(() => {
          @Deprecated({ since: '2.0', removeIn: '3.0', deprecatedAt: '2026-12-01', sunset })
          class C {}
          return C;
        }),
        'leyyo.core.deprecated.sunset-not-after',
        sunset,
      );
    }
    assert.equal(
      codeOfClass(() => {
        @Deprecated({
          since: '2.0',
          removeIn: '3.0',
          deprecatedAt: '2024-02-29',
          sunset: '2024-03-01',
        })
        class D {}
        return D;
      }),
      undefined,
    );
  });
});
