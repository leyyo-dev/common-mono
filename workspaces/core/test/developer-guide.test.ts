import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  asl,
  compileHandler,
  config,
  ConfigLoadError,
  Container,
  defineEndpoint,
  defineHost,
  DeveloperError,
  DeveloperWarning,
  developerWarnings,
  Field,
  inject,
  Inject,
  Injectable,
  logger,
  Output,
  renderText,
  testResets,
  token,
} from '@leyyo/core';
import { developerWhere } from '../src/errors/developer-where.ts';
import { Config } from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

afterEach(async () => {
  await testResets.$testRun();
});

const hostDef = defineHost({ fqn: 'guide-test.Controller', context: 'http' });
const Controller = hostDef.factory(() => hostDef.decorate());
const routeDef = defineEndpoint<string>({ fqn: 'guide-test.Route', context: 'http' });
const Route = routeDef.factory((path: string) => routeDef.decorate(path));

class OrderDto {
  @Field('number')
  total!: number;
  @Field('leyyo.core.PlainText')
  code!: string;
}

@Controller()
class OrderController {
  @Route('/orders')
  @Output(OrderDto)
  get(): unknown {
    return { total: 'twelve', code: 'A-1' };
  }
}

@Injectable()
class Left {
  readonly right = inject(Right);
}

@Injectable()
class Right {
  readonly left = inject(Left);
}

@Config('guide-test.ShopConfig', { prefix: 'SHOP' })
class ShopConfig {
  @Field('leyyo.core.Integer')
  limit = 10;
}

describe('developer errors that guide', () => {
  test('[common-t388] where is the line of the code that made it; a given where wins', () => {
    const made = new DeveloperError('guide-test.wrong', 'Wrong', { option: 'x' });
    assert.match(made.where ?? '', /test[\\/]developer-guide\.test\.ts:\d+$/);
    assert.ok(!('where' in made.params));
    const given = new DeveloperError('guide-test.wrong', 'Wrong', { where: 'a.ts:3 -> b.ts:9' });
    assert.equal(given.where, 'a.ts:3 -> b.ts:9');
  });

  test('[common-t389] the text log prints where, hint and the lines of fix under the error', () => {
    const lines = logger.$testCapture();
    logger.named('guide-test').error(
      'setup failed',
      new DeveloperError('guide-test.wrong', 'Wrong', {
        hint: 'The rule in one sentence.',
        fix: 'Do this:\nfoo();',
      }),
    );
    const text = renderText(lines[0] ?? { level: 'info', time: new Date(), message: '' });
    assert.match(text, /\n {4}where: (.*[\\/])?test[\\/]developer-guide\.test\.ts:\d+\n/);
    assert.ok(text.includes('\n    hint:  The rule in one sentence.\n'));
    assert.ok(text.includes('\n    fix:   Do this:\n           foo();'));
    testMatch.like(lines[0]?.error?.params, { hint: 'The rule in one sentence.' });
  });

  test('[common-t1692] a line break in a message, a hint or a fix never forges a line, also in a cause', () => {
    const lines = logger.$testCapture();
    const cause = new DeveloperError('guide-test.inner', 'Inner\nFAKE head', {
      hint: 'Why\r\nFAKE why',
      fix: 'Step one\nStep two\rFAKE fix',
    });
    logger.named('guide-test').error('setup failed', new Error('Outer\nFAKE outer', { cause }));
    const text = renderText(lines[0] ?? { level: 'info', time: new Date(), message: '' });
    for (const line of text.split('\n')) {
      assert.ok(!line.startsWith('FAKE'), line);
    }
    assert.ok(text.includes('caused by: '));
    assert.ok(text.includes('Inner\\nFAKE head'));
    assert.ok(text.includes('    hint:  Why\\r\\nFAKE why\n'));
    assert.ok(text.includes('           Step two\\rFAKE fix'));
  });

  test('[common-t390] a wrong @Output names the fields and their types, never the values', async () => {
    const plan = compileHandler(OrderController, 'get', {
      container: new Container({ classes: [OrderController] }),
    });
    const result = await asl.run('test', () => plan.invoke({}));
    assert.equal(result.ok, false);
    testMatch.same(result.error.params['mismatches'], ['$.total: expected number, got string']);
    assert.ok(String(result.error.params['fix']).includes('$.total: expected number, got string'));
    assert.ok(!String(result.error.params['fix']).includes('twelve'));
  });

  test('[common-t391] a config load lists every key and its problem in fix, never a value', () => {
    const values: Record<string, unknown> = { SHOP_LIMIT: 'many' };
    const source = testTool.source(values);
    let error: unknown;
    try {
      config.load({ sources: [source] });
      config.get(ShopConfig);
    } catch (e) {
      error = e;
    }
    assert.ok(error instanceof ConfigLoadError);
    const fix = String(error.params['fix']);
    assert.ok(fix.includes('SHOP_LIMIT'));
    assert.ok(!fix.includes('many'));
  });

  test('[common-t392] a dependency cycle tells which accessor breaks it', () => {
    const container = new Container({ classes: [Left, Right] });
    const error = testTool.errorOf(() => container.get(Left)) as DeveloperError;
    assert.equal(error.code, 'leyyo.core.di.cycle');
    assert.ok(String(error.params['fix']).includes('accessor'));
    assert.equal(typeof error.params['hint'], 'string');
  });
});

describe('the page of a key on the leyyo site', () => {
  test('[common-t1314] a leyyo key has its address, kept out of the message and the params', () => {
    const error = new DeveloperError('leyyo.core.asl.no-context', 'x needs an active context', {
      action: 'x',
    });
    assert.equal(error.address, 'https://leyyo.dev/e-leyyo.core.asl.no-context/');
    assert.equal(error.message, 'x needs an active context');
    testMatch.same(Object.keys(error.params).sort(), ['$code', 'action']);
    assert.equal(
      new DeveloperWarning('leyyo.core.settings.unmatched', 'x').address,
      'https://leyyo.dev/e-leyyo.core.settings.unmatched/',
    );
    // An application's own key has no page on the leyyo site.
    assert.equal(new DeveloperError('guide-test.wrong', 'Wrong').address, undefined);
    assert.equal(new DeveloperWarning('guide.test.wide', 'Wide').address, undefined);
    assert.equal(
      DeveloperError.addressOf('leyyo.http.invalid-header'),
      'https://leyyo.dev/e-leyyo.http.invalid-header/',
    );
  });

  test('[common-t1315] the JSON log keeps the address as a field, the text log prints it as docs', () => {
    const lines = logger.$testCapture();
    logger.named('guide-test').error(
      'setup failed',
      new DeveloperError('leyyo.core.asl.no-context', 'x needs an active context', {
        hint: 'The rule in one sentence.',
        fix: 'Do this.',
      }),
    );
    developerWarnings.warn(
      'leyyo.core.settings.unmatched',
      'settings x matches no @Settings class',
    );
    developerWarnings.warn('guide.test.wide', 'Wide');
    assert.equal(lines[0]?.error?.address, 'https://leyyo.dev/e-leyyo.core.asl.no-context/');
    assert.equal(lines[1]?.error?.address, 'https://leyyo.dev/e-leyyo.core.settings.unmatched/');
    assert.equal(lines[2]?.error?.address, undefined);
    const empty = { level: 'info', time: new Date(), message: '' } as const;
    const text = renderText(lines[0]);
    assert.ok(
      text.includes(
        '\n    fix:   Do this.\n    docs:  https://leyyo.dev/e-leyyo.core.asl.no-context/',
      ),
    );
    assert.ok(!renderText(lines[2] ?? empty).includes('docs:'));
  });
});

describe('where and the class of a decorator', () => {
  /** A stack of tsc's output: the decorator runs in __esDecorate, called by a static block. */
  const tscStack = [
    'Error: x',
    '    at __esDecorate (/srv/velo/dist/orders/order.dto.js:19:40)',
    '    at OrderDto.<static_initializer> (/srv/velo/dist/orders/order.dto.js:52:13)',
    '    at /srv/velo/dist/orders/order.dto.js:46:5',
  ].join('\n');

  test('[common-t1838] where skips the decorator helpers a compiler writes into the file, and the class is read from the static block', () => {
    assert.match(developerWhere.find(tscStack) ?? '', /order\.dto\.js:52$/);
    assert.equal(developerWhere.classOf(tscStack), 'OrderDto');
    const esbuild = [
      'Error: x',
      '    at __decorateElement (/srv/velo/dist/orders/order.dto.js:36:28)',
      '    at /srv/velo/dist/orders/order.dto.js:65:1',
    ].join('\n');
    assert.match(developerWhere.find(esbuild) ?? '', /order\.dto\.js:65$/);
    assert.equal(developerWhere.classOf(esbuild), undefined);
  });

  test('[common-t2264] a static block without the class in its frame (Node.js 24): the class is read from the compiled file, for each member of it', async () => {
    const { mkdtempSync, writeFileSync, rmSync, realpathSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'leyyo-where-')));
    try {
      const lines = [
        'let InvoicePrinter = (() => {',
        '    return class InvoicePrinter {',
        '        static {',
        '            __esDecorate(this, null, a, { kind: "method", name: "first", static: false }, null, x);',
        '            __esDecorate(this, null, b, { kind: "method", name: "second", static: false }, null, x);',
        '        }',
        '    };',
        '})();',
        'class Other extends Base {',
        '    static {',
        '        __esDecorate(this, null, c, { kind: "field", name: "third", static: true }, null, x);',
        '    }',
        '}',
      ];
      const file = join(dir, 'invoice-printer.js');
      writeFileSync(file, lines.join('\n'));
      const stackAt = (line: number): string =>
        [
          'Error: x',
          `    at __esDecorate (${file}:1:1)`,
          `    at <static_initializer> (${file}:${String(line)}:13)`,
          `    at ${file}:2:12`,
        ].join('\n');
      assert.equal(developerWhere.classOf(stackAt(4)), 'InvoicePrinter');
      assert.equal(developerWhere.classOf(stackAt(5)), 'InvoicePrinter');
      assert.equal(developerWhere.classOf(stackAt(11)), 'Other');
      // A file that cannot be read, or a block with no class before it, names no class.
      const missing = stackAt(4).replaceAll(file, join(dir, 'gone.js'));
      assert.equal(developerWhere.classOf(missing), undefined);
      writeFileSync(file, 'static {\n  x();\n}\n');
      assert.equal(developerWhere.classOf(stackAt(2)), undefined);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('[common-t1880] without source maps on, where maps a compiled file through the map next to it', async () => {
    const { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'leyyo-where-')));
    try {
      mkdirSync(join(dir, 'dist'));
      writeFileSync(join(dir, 'dist', 'mapped.js'), '\n\nthrow 1;\n');
      // Line 3 of the compiled file is line 10 of the source.
      writeFileSync(
        join(dir, 'dist', 'mapped.js.map'),
        JSON.stringify({
          version: 3,
          sources: ['../src/mapped.ts'],
          names: [],
          mappings: ';;AAST',
        }),
      );
      writeFileSync(join(dir, 'dist', 'plain.js'), '\n');
      const stackOf = (file: string): string =>
        ['Error: x', `    at make (${join(dir, 'dist', file)}:3:1)`].join('\n');
      assert.match(developerWhere.find(stackOf('mapped.js')) ?? '', /src[\\/]mapped\.ts:10$/);
      assert.match(developerWhere.find(stackOf('plain.js')) ?? '', /dist[\\/]plain\.js:3$/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('[common-t1839] a member is named with its class when the stack names it', () => {
    let place = '';
    class OrderDto {
      total = 0;
      static {
        place = developerWhere.placeOf('total');
      }
    }
    assert.equal(OrderDto.name, 'OrderDto');
    assert.equal(place, 'OrderDto.total');
    assert.equal(developerWhere.placeOf('total'), 'total');
  });

  test('[common-t1840] @Field() without a type suggests a type of the field, not a record', () => {
    const error = testTool.errorOf(() => {
      class RiderDto {
        @Field()
        name!: string;
      }
      return RiderDto;
    }) as DeveloperError;
    assert.equal(error.code, 'leyyo.core.dto.no-type');
    const fix = String(error.params['fix']);
    assert.ok(fix.includes("@Field('string')"), fix);
    assert.ok(!fix.includes('Record<'), fix);
  });

  test('[common-t1841] no-provider names the file of the class that needs the key, on a developer machine only', async () => {
    const MAILER = token<string>('guide-test.Mailer');
    config.load({ sources: [testTool.source({ IS_LOCAL: 'true' }, 'env')] });
    @Injectable({ eager: true })
    class Templates {
      @Inject(MAILER)
      accessor mailer!: string;
    }
    const local = new Container({ classes: [Templates] });
    await local.init();
    const error = testTool.errorOf(() => {
      local.lock();
    }) as DeveloperError;
    assert.equal(error.code, 'leyyo.core.di.no-provider');
    assert.match(String(error.params['file']), /test[\\/]developer-guide\.test\.ts:\d+$/);
    assert.equal(error.where, error.params['file']);
    assert.match(error.message, /Templates\.mailer \(.*developer-guide\.test\.ts:\d+\)$/);

    config.$testReset();
    config.load({ sources: [testTool.source({ IS_LOCAL: 'false' }, 'env')] });
    @Injectable({ eager: true })
    class Letters {
      @Inject(MAILER)
      accessor mailer!: string;
    }
    const server = new Container({ classes: [Letters] });
    await server.init();
    const quiet = testTool.errorOf(() => {
      server.lock();
    }) as DeveloperError;
    assert.equal(quiet.code, 'leyyo.core.di.no-provider');
    assert.equal(quiet.params['file'], undefined);
  });
});
