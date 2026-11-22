import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { editor } from '@leyyo/common-i18n/editor';
import { editorProject } from '../../core/test/fixtures/editor-project.ts';

const PACKAGE = JSON.stringify({
  name: '@velo/orders',
  dependencies: {
    '@leyyo/core': '^2.0.0',
    '@leyyo/common-i18n': '^2.0.0',
    '@velo/catalog': '^1.0.0',
  },
});

/** The error classes of @leyyo/core as the type checker sees them, and a dependency with texts. */
const MODULES = {
  'node_modules/@leyyo/core/package.json': JSON.stringify({
    name: '@leyyo/core',
    types: './index.d.ts',
  }),
  'node_modules/@leyyo/core/index.d.ts': [
    'export declare class BaseError extends Error {}',
    'export declare class DeveloperError extends BaseError {}',
    'export declare class LateSetupError extends DeveloperError {}',
    'export declare class HttpError extends BaseError {}',
    'export declare class ConflictError extends HttpError {}',
    'export declare function ErrorDef(options: object): (target: unknown, context: unknown) => void;',
    '',
  ].join('\n'),
  'node_modules/@leyyo/common-i18n/package.json': JSON.stringify({
    name: '@leyyo/common-i18n',
    types: './index.d.ts',
  }),
  'node_modules/@leyyo/common-i18n/index.d.ts': [
    'export declare const texts: {',
    '  find(root: string, key: string): string | undefined;',
    '  entries(root: string): Record<string, string>;',
    '};',
    '',
  ].join('\n'),
  'node_modules/@velo/catalog/package.json': JSON.stringify({ name: '@velo/catalog' }),
  'node_modules/@velo/catalog/dist/assets/i18n/en.json': JSON.stringify({
    'velo.catalog.BikeKind': { city: 'City bike', cargo: 'Cargo bike' },
  }),
};

const ERRORS = [
  "import { ConflictError, DeveloperError, ErrorDef } from '@leyyo/core';",
  "import { FQN } from '../fqn.ts';",
  "@ErrorDef({ message: 'Bike {{bikeId}} is out of stock', fqn: FQN.of('OutOfStockError') })",
  'export class OutOfStockError extends ConflictError {}',
  "@ErrorDef({ fqn: FQN.of('CartLockedError') })",
  'export class CartLockedError extends ConflictError {}',
  "@ErrorDef({ fqn: FQN.of('PaymentDeclinedError') })",
  'export class PaymentDeclinedError extends ConflictError {',
  "  static override readonly defMessage = 'The payment was declined';",
  '}',
  '// Developer errors have no texts; a class that is not exported neither.',
  "@ErrorDef({ fqn: FQN.of('BadSetupError') })",
  'export class BadSetupError extends DeveloperError {}',
  "@ErrorDef({ fqn: FQN.of('HiddenError') })",
  'class HiddenError extends ConflictError {}',
  'export const hidden = HiddenError;',
  '',
].join('\n');

const SORTED = `{
    "velo.orders.error": {
        "CartLockedError": "Cart {{cartId}} is locked",
        "VoucherExpiredError": "The voucher expired"
    }
}
`;

describe('error texts', () => {
  test('[common-t1175] warns on an exported error class without its English text', () => {
    const project = editorProject({
      'package.json': PACKAGE,
      ...MODULES,
      'src/assets/i18n/en.json': SORTED,
      'src/errors/order.errors.ts': ERRORS,
    });
    assert.deepEqual(project.diagnostics(editor, 'src/errors/order.errors.ts'), [
      'leyyo.i18n.error-text: OutOfStockError has no text in src/assets/i18n/en.json under "velo.orders.error"',
      'leyyo.i18n.error-text: PaymentDeclinedError has no text in src/assets/i18n/en.json under "velo.orders.error"',
    ]);
    const [first] = editor.diagnostics?.(project.context('src/errors/order.errors.ts')) ?? [];
    assert.equal(first?.start, project.at('src/errors/order.errors.ts', 'OutOfStockError extends'));
  });

  test('[common-t1176] the fix inserts the text in sorted order, indented like the file', () => {
    const project = editorProject({
      'package.json': PACKAGE,
      ...MODULES,
      'src/assets/i18n/en.json': SORTED,
      'src/errors/order.errors.ts': ERRORS,
    });
    const at = project.at('src/errors/order.errors.ts', 'OutOfStockError extends', 3);
    const [fix] = project.fixes(editor, 'src/errors/order.errors.ts', at);
    assert.equal(fix?.description, 'Add the text of OutOfStockError to src/assets/i18n/en.json');
    const written = project.applied(fix, 'src/assets/i18n/en.json');
    assert.equal(
      written,
      SORTED.replace(
        '        "VoucherExpiredError"',
        '        "OutOfStockError": "Bike {{bikeId}} is out of stock",\n        "VoucherExpiredError"',
      ),
    );
    assert.deepEqual(JSON.parse(written), {
      'velo.orders.error': {
        CartLockedError: 'Cart {{cartId}} is locked',
        OutOfStockError: 'Bike {{bikeId}} is out of stock',
        VoucherExpiredError: 'The voucher expired',
      },
    });
    const declined = project.at('src/errors/order.errors.ts', 'PaymentDeclinedError extends');
    const [last] = project.fixes(editor, 'src/errors/order.errors.ts', declined);
    assert.match(
      project.applied(last ?? fix, 'src/assets/i18n/en.json'),
      /"PaymentDeclinedError": "The payment was declined",\n {8}"VoucherExpiredError"/,
    );
  });

  test('[common-t1177] a new root, a new file', () => {
    const other = '{\n  "velo.orders.OrderChannel": {\n    "web": "Web shop"\n  }\n}\n';
    const project = editorProject({
      'package.json': PACKAGE,
      ...MODULES,
      'src/assets/i18n/en.json': other,
      'src/errors/order.errors.ts': ERRORS,
    });
    const at = project.at('src/errors/order.errors.ts', 'CartLockedError extends');
    const [fix] = project.fixes(editor, 'src/errors/order.errors.ts', at);
    const written = project.applied(
      fix ?? { name: '', description: '', changes: [] },
      'src/assets/i18n/en.json',
    );
    assert.equal(
      written,
      '{\n  "velo.orders.OrderChannel": {\n    "web": "Web shop"\n  },\n  "velo.orders.error": {\n    "CartLockedError": "Cart locked"\n  }\n}\n',
    );
    const bare = editorProject({
      'package.json': PACKAGE,
      ...MODULES,
      'src/errors/order.errors.ts': ERRORS,
    });
    const [created] = bare.fixes(editor, 'src/errors/order.errors.ts', at);
    const change = created?.changes[0];
    assert.equal(change?.isNew, true);
    assert.deepEqual(JSON.parse(change.edits[0]?.newText ?? ''), {
      'velo.orders.error': { CartLockedError: 'Cart locked' },
    });
  });
});

describe('text keys', () => {
  test('[common-t1178] completes the roots, then the keys of a root, of the package and its dependencies', () => {
    const lookup = [
      "import { texts as t } from '@leyyo/common-i18n';",
      "t.find('velo.catalog.BikeKind', 'ca');",
      "t.entries('');",
      "other.find('velo.catalog.BikeKind', '');",
      '',
    ].join('\n');
    const project = editorProject({
      'package.json': PACKAGE,
      ...MODULES,
      'src/assets/i18n/en.json': SORTED,
      'src/lookup.ts': lookup,
    });
    const root = project.at('src/lookup.ts', "'velo.catalog", 2);
    assert.deepEqual(project.completions(editor, 'src/lookup.ts', root), [
      'velo.catalog.BikeKind',
      'velo.orders.error',
    ]);
    const key = project.at('src/lookup.ts', "'ca'", 2);
    assert.deepEqual(project.completions(editor, 'src/lookup.ts', key), ['cargo', 'city']);
    const entries = project.at('src/lookup.ts', "t.entries('", 11);
    assert.equal(project.completions(editor, 'src/lookup.ts', entries).length, 2);
    const other = project.at('src/lookup.ts', "BikeKind', ''", 13);
    assert.deepEqual(project.completions(editor, 'src/lookup.ts', other), []);
  });
});
