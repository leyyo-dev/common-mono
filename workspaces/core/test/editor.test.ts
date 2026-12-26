import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { BUILTIN_TYPES } from '@leyyo/core';
import { EDITOR_BUILTIN_TYPES, editor } from '@leyyo/core/editor';
import { keyOfName } from '../src/config/key-name.ts';
import { editorProject } from './fixtures/editor-project.ts';

const PACKAGE = JSON.stringify({
  name: '@velo/orders',
  dependencies: { '@leyyo/core': '^2.0.0', '@velo/catalog': '^1.0.0' },
});

/** A dependency with a manifest: a literal, a validator and a config section. */
const CATALOG = {
  'node_modules/@velo/catalog/package.json': JSON.stringify({ name: '@velo/catalog' }),
  'node_modules/@velo/catalog/dist/leyyo.manifest.json': JSON.stringify({
    version: 1,
    entries: [
      { kind: 'literal', name: 'BikeKind', fqn: 'velo.catalog.BikeKind' },
      { kind: 'validator', name: 'FrameSize', fqn: 'velo.catalog.FrameSize' },
      {
        kind: 'config',
        name: 'CatalogConfig',
        fqn: 'velo.catalog.CatalogConfig',
        prefix: 'CATALOG',
      },
    ],
  }),
};

describe('ctx: defineAslRules', () => {
  const ctx = [
    "import { defineAslRules, defineLiteral } from '@leyyo/core';",
    "import { FQN } from './fqn.ts';",
    "export const OrderChannelItems = ['web', 'shop'] as const;",
    "defineLiteral(OrderChannelItems, FQN.of('OrderChannel'));",
    'interface OrderFields { shopId: string; channel: string; kind: string; size: number; legacy: string; other: string }',
    "export const orderCtx = defineAslRules<OrderFields>(FQN.of('OrderCtx'), {",
    "  shopId: { type: 'leyyo.core.PlainText', setOnce: true },",
    "  channel: 'velo.orders.OrderChanel',",
    "  kind: 'List<velo.catalog.BikeKind>',",
    "  size: { type: 'velo.catalog.FrameSise' },",
    "  legacy: 'text',",
    "  other: 'velo.billing.Invoice | null',",
    '});',
    '',
  ].join('\n');
  const files = { 'package.json': PACKAGE, ...CATALOG, 'src/order.ctx.ts': ctx };

  test('[common-t479] completes the types of a schema: built-ins, own and the dependencies', () => {
    const project = editorProject(files);
    const at = project.at('src/order.ctx.ts', "'velo.orders.OrderChanel'", 6);
    const names = project.completions(editor, 'src/order.ctx.ts', at);
    assert.ok(names.includes('leyyo.core.PlainText'));
    assert.ok(names.includes('velo.orders.OrderChannel'));
    assert.ok(names.includes('velo.catalog.BikeKind'));
    assert.ok(names.indexOf('velo.orders.OrderChannel') < names.indexOf('velo.catalog.BikeKind'));
    const replaced = editor.completions?.(project.context('src/order.ctx.ts'), at)[0]?.replacement;
    assert.deepEqual(replaced, { start: at - 5, length: 'velo.orders.OrderChanel'.length });
    // Inside List<…> only the name at the cursor is replaced.
    const inList = project.at('src/order.ctx.ts', 'velo.catalog.BikeKind', 3);
    const listed = editor.completions?.(project.context('src/order.ctx.ts'), inList)[0];
    assert.deepEqual(listed?.replacement, {
      start: inList - 3,
      length: 'velo.catalog.BikeKind'.length,
    });
    // Outside a schema nothing is added.
    const outside = project.at('src/order.ctx.ts', "'web'", 1);
    assert.deepEqual(project.completions(editor, 'src/order.ctx.ts', outside), []);
  });

  test('[common-t2097] a built-in type a dependency also lists is completed once', () => {
    // The manifest of the core lists its own types, which are the built-ins of the list.
    const project = editorProject({
      ...files,
      'node_modules/@leyyo/core/package.json': JSON.stringify({ name: '@leyyo/core' }),
      'node_modules/@leyyo/core/dist/leyyo.manifest.json': JSON.stringify({
        version: 1,
        entries: [
          { kind: 'validator', name: 'PlainText', fqn: 'leyyo.core.PlainText' },
          { kind: 'validator', name: 'Integer', fqn: 'leyyo.core.Integer' },
          { kind: 'validator', name: 'Other', fqn: 'leyyo.core.OtherOfTheCore' },
        ],
      }),
    });
    const at = project.at('src/order.ctx.ts', "'velo.orders.OrderChanel'", 6);
    const names = project.completions(editor, 'src/order.ctx.ts', at);
    assert.ok(names.includes('leyyo.core.OtherOfTheCore'));
    assert.deepEqual(
      names.filter((n, index) => names.indexOf(n) !== index),
      [],
    );
    assert.equal(names.filter((n) => n === 'leyyo.core.PlainText').length, 1);
    assert.equal(names.filter((n) => n === 'leyyo.core.Integer').length, 1);
  });

  test('[common-t480] warns on a type nobody defines below a known namespace', () => {
    const project = editorProject(files);
    assert.deepEqual(project.diagnostics(editor, 'src/order.ctx.ts'), [
      "leyyo.ctx.type: channel of FQN.of('OrderCtx'): the type 'velo.orders.OrderChanel' is not defined in velo.orders",
      "leyyo.ctx.type: size of FQN.of('OrderCtx'): the type 'velo.catalog.FrameSise' is not defined in velo.catalog",
      "leyyo.ctx.type: legacy of FQN.of('OrderCtx'): 'text' is not a built-in type",
    ]);
  });

  test('[common-t481] the copy of the built-in types matches the registry', () => {
    assert.deepEqual([...EDITOR_BUILTIN_TYPES], [...BUILTIN_TYPES]);
  });
});

describe('types: @Field, @Input, @Output and @InputFor', () => {
  const dto = [
    "import { Field as F, Fqn, Input, InputFor, Output, setFqn } from '@leyyo/core';",
    "import { Field } from 'other-orm';",
    "import { FQN } from './fqn.ts';",
    "@Fqn(FQN.of('OrderLine'))",
    'export class OrderLine {',
    "  @F('leyyo.core.PlainText') sku!: string;",
    "  @F('velo.catalog.FrameSise') size!: number;",
    "  @Field('velo.orders.Anything') loose!: string;",
    '}',
    'export class OrderView {}',
    "setFqn(OrderView, 'velo.orders.OrderView');",
    'export class OrderController {',
    "  @Input('velo.orders.OrderLine[]')",
    "  @InputFor('application/json-patch+json', 'velo.orders.OrderLne[]')",
    "  @Output('velo.orders.OrderView | text')",
    '  patch(): void {}',
    '}',
    '',
  ].join('\n');
  const files = { 'package.json': PACKAGE, ...CATALOG, 'src/order.dto.ts': dto };

  test('[common-t2020] completes the type names of the type decorators of @leyyo/core', () => {
    const project = editorProject(files);
    const at = project.at('src/order.dto.ts', "'leyyo.core.PlainText'", 6);
    const names = project.completions(editor, 'src/order.dto.ts', at);
    assert.ok(names.includes('leyyo.core.PlainText'));
    assert.ok(names.includes('velo.orders.OrderLine'));
    assert.ok(names.includes('velo.orders.OrderView'));
    assert.ok(names.includes('velo.catalog.FrameSize'));
    // The second argument of @InputFor, not its media type.
    const media = project.at('src/order.dto.ts', "'application/json-patch+json'", 3);
    assert.deepEqual(project.completions(editor, 'src/order.dto.ts', media), []);
    // A decorator of the same name from another library is no site.
    const other = project.at('src/order.dto.ts', "'velo.orders.Anything'", 3);
    assert.deepEqual(project.completions(editor, 'src/order.dto.ts', other), []);
  });

  test('[common-t2021] warns on a type name of a type decorator nobody defines', () => {
    const project = editorProject(files);
    assert.deepEqual(project.diagnostics(editor, 'src/order.dto.ts'), [
      "leyyo.type.name: @Field of OrderLine.size: the type 'velo.catalog.FrameSise' is not defined in velo.catalog",
      "leyyo.type.name: @InputFor of OrderController.patch: the type 'velo.orders.OrderLne' is not defined in velo.orders",
      "leyyo.type.name: @Output of OrderController.patch: 'text' is not a built-in type",
    ]);
  });
});

describe('types: a module that only import type reaches', () => {
  const extra = [
    "import { Field, Fqn } from '@leyyo/core';",
    "@Fqn('velo.orders.Extra')",
    'export class Extra {',
    "  @Field('leyyo.core.PlainText') name!: string;",
    '}',
    '',
  ].join('\n');
  const reserve = (imports: string): string =>
    [
      "import { Field, Fqn } from '@leyyo/core';",
      imports,
      "@Fqn('velo.orders.Reserve')",
      'export class Reserve {',
      "  @Field('velo.orders.Extra[]') extras!: Extra[];",
      '}',
      '',
    ].join('\n');
  const WARNING =
    "leyyo.type.unloaded: @Field of Reserve.extras: the module ./extra.ts of 'velo.orders.Extra' is imported only with import type, so it never runs and the start refuses the type (leyyo.core.handler.unknown-type); add import './extra.ts';";

  test('[common-t2259] a type of the package whose module only import type reaches is a warning; a type-only named import counts too', () => {
    for (const imports of [
      "import type { Extra } from './extra.ts';",
      "import { type Extra } from './extra.js';",
    ]) {
      const project = editorProject({
        'package.json': PACKAGE,
        'src/extra.ts': extra,
        'src/reserve.ts': reserve(imports),
      });
      assert.deepEqual(project.diagnostics(editor, 'src/reserve.ts'), [WARNING], imports);
    }
  });

  test('[common-t2260] a value import, a side-effect import, an export from or an import() anywhere in the package loads the module; a module nobody imports is not warned of', () => {
    const typed = reserve("import type { Extra } from './extra.ts';");
    for (const other of [
      "import './extra.ts';",
      "import { Extra } from './extra';",
      "export { Extra } from './extra.ts';",
      "export const load = () => import('./extra.ts');",
    ]) {
      const project = editorProject({
        'package.json': PACKAGE,
        'src/extra.ts': extra,
        'src/reserve.ts': typed,
        'src/main.ts': other,
      });
      assert.deepEqual(project.diagnostics(editor, 'src/reserve.ts'), [], other);
    }
    const project = editorProject({
      'package.json': PACKAGE,
      'src/extra.ts': extra,
      'src/reserve.ts': reserve('type Extra = { name: string };'),
    });
    assert.deepEqual(project.diagnostics(editor, 'src/reserve.ts'), []);
    // A test file's value import loads nothing of the application.
    const tested = editorProject({
      'package.json': PACKAGE,
      'src/extra.ts': extra,
      'src/reserve.ts': typed,
      'src/extra.test.ts': "import './extra.ts';",
    });
    assert.deepEqual(tested.diagnostics(editor, 'src/reserve.ts'), [WARNING]);
  });
});

describe('decorators: targets from the manifests', () => {
  const HTTP = {
    'node_modules/@leyyo/common-http/package.json': JSON.stringify({ name: '@leyyo/common-http' }),
    'node_modules/@leyyo/common-http/dist/leyyo.manifest.json': JSON.stringify({
      version: 1,
      entries: [
        { kind: 'decorator', name: 'Post', fqn: 'leyyo.http.Post', targets: ['method'] },
        { kind: 'decorator', name: 'Body', fqn: 'leyyo.http.Body', targets: ['field', 'accessor'] },
        { kind: 'decorator', name: 'Loose', fqn: 'leyyo.http.Loose' },
      ],
    }),
  };
  const controller = [
    "import { Body, Loose, Post as P } from '@leyyo/common-http';",
    "import { Post } from './own.ts';",
    'export class OrderController {',
    '  @P() name!: string;',
    '  @Body() accessor note = "";',
    '  @Body() get total(): number { return 1; }',
    '  @Loose() other!: string;',
    '  @Post() own!: string;',
    '  @P() create(): void {}',
    '}',
    '@Body()',
    'export class Wrong {}',
    '',
  ].join('\n');
  const files = {
    'package.json': JSON.stringify({
      name: '@velo/orders',
      dependencies: { '@leyyo/core': '^2.0.0', '@leyyo/common-http': '^2.0.0' },
    }),
    ...HTTP,
    'src/order.controller.ts': controller,
    'src/own.ts':
      'export const Post = (): ((v: unknown, c: unknown) => void) => () => undefined;\n',
  };

  test('[common-t2022] underlines a decorator of a package on a target its manifest does not name', () => {
    const project = editorProject(files);
    assert.deepEqual(project.diagnostics(editor, 'src/order.controller.ts'), [
      'leyyo.decorator.target: @Post of @leyyo/common-http goes on a method, not on a field (OrderController.name)',
      'leyyo.decorator.target: @Body of @leyyo/common-http goes on a field or an accessor, not on a getter (OrderController.total)',
      'leyyo.decorator.target: @Body of @leyyo/common-http goes on a field or an accessor, not on a class (Wrong)',
    ]);
  });
});

describe('env: @Config against the env files', () => {
  const dbConfig = [
    "import { Alias, Config, ConfigKey, Field, Secret } from '@leyyo/core';",
    "import { FQN } from '../fqn.ts';",
    'class PoolDto {',
    "  @Field('leyyo.core.Integer') max!: number;",
    "  @Field('leyyo.core.Integer') min = 1;",
    '}',
    "@Config(FQN.of('OrdersDbConfig'), { prefix: 'ORDERS_DB', fallback: 'SQL_PG', path: 'velo.orders-db' })",
    'export class OrdersDbConfig {',
    "  @Field('leyyo.core.PlainText') host!: string;",
    "  @Field('leyyo.core.Integer') port = 5432;",
    "  @Field('leyyo.core.PlainText') @Secret() password!: string;",
    "  @Field('leyyo.core.PlainText') @Alias('PGDATABASE') database!: string;",
    "  @Field('leyyo.core.PlainText') user!: string;",
    "  @Field('leyyo.core.PlainText') schema?: string;",
    "  @Field('leyyo.core.PlainText') region!: string | undefined;",
    "  @Field('leyyo.core.Integer') @ConfigKey() timeoutMs!: number;",
    '  @Field(PoolDto) pool!: PoolDto;',
    '}',
    "@Config(FQN.of('ReportsConfig'), { prefix: 'REPORTS', onDemand: true })",
    'export class ReportsConfig {',
    "  @Field('leyyo.core.PlainText') bucket!: string;",
    '}',
    "@Config(FQN.of('MailConfig'), { prefix: 'MAIL', switchable: true })",
    'export class MailConfig {',
    "  @Field('leyyo.core.PlainText') host!: string;",
    '}',
    "@Config(FQN.of('PaymentsConfig'), { prefix: '' })",
    'export class PaymentsConfig {}',
    '',
  ].join('\n');
  const files = {
    'package.json': PACKAGE,
    ...CATALOG,
    'src/config/orders-db.config.ts': dbConfig,
    '.env': 'ORDERS_DB_HOST=db.velo.example\nPGDATABASE=orders\nMAIL=off\n',
    '.env.example':
      '# The orders database\nexport SQL_PG_USER=\nCATALOG_URL=\nSHOP_API_URL=\nSHOP_API_KEY=',
  };

  test('[common-t482] warns on the required keys set in no env file, at their fields', () => {
    const project = editorProject(files);
    assert.deepEqual(project.diagnostics(editor, 'src/config/orders-db.config.ts'), [
      'leyyo.env.missing: ORDERS_DB_PASSWORD is required, but set in none of .env, .env.example',
      'leyyo.env.missing: ORDERS_DB_POOL_MAX is required, but set in none of .env, .env.example',
    ]);
    const found = editor.diagnostics?.(project.context('src/config/orders-db.config.ts')) ?? [];
    assert.equal(found[1]?.start, project.at('src/config/orders-db.config.ts', 'pool!'));
    assert.equal(found[0]?.severity, 'warning');
  });

  test('[common-t483] the fix adds the key to .env.example', () => {
    const project = editorProject(files);
    const at = project.at('src/config/orders-db.config.ts', 'password!', 2);
    const [fix] = project.fixes(editor, 'src/config/orders-db.config.ts', at);
    assert.equal(fix?.description, 'Add ORDERS_DB_PASSWORD to .env.example');
    assert.equal(
      project.applied(fix, '.env.example'),
      `${files['.env.example']}\nORDERS_DB_PASSWORD=\n`,
    );
    assert.deepEqual(project.fixes(editor, 'src/config/orders-db.config.ts', 0), []);
  });

  test('[common-t484] a package without env files is not checked', () => {
    const project = editorProject({
      'package.json': PACKAGE,
      'src/config/orders-db.config.ts': dbConfig,
    });
    assert.deepEqual(project.diagnostics(editor, 'src/config/orders-db.config.ts'), []);
  });

  test('[common-t485] completes a prefix: the class name, then the unclaimed keys of the env files', () => {
    const shop = [
      "import { Config, forkConfig } from '@leyyo/core';",
      "import { FQN } from '../fqn.ts';",
      "@Config(FQN.of('ShopApiConfig'), { prefix: '' })",
      'export class ShopApiConfig {}',
      "forkConfig(ShopApiConfig, FQN.of('ReplicaShopApiConfig'), { prefix: '' });",
      '',
    ].join('\n');
    const project = editorProject({ ...files, 'src/config/shop-api.config.ts': shop });
    const at = project.at('src/config/shop-api.config.ts', "prefix: ''", 9);
    // ORDERS_DB, MAIL (sections of the package) and CATALOG (a dependency's manifest) are taken.
    assert.deepEqual(project.completions(editor, 'src/config/shop-api.config.ts', at), [
      'SHOP_API',
      'SHOP',
      'SQL',
      'SQL_PG',
    ]);
    const fork = project.at('src/config/shop-api.config.ts', "prefix: '' });", 9);
    assert.equal(
      project.completions(editor, 'src/config/shop-api.config.ts', fork)[0],
      'REPLICA_SHOP_API',
    );
  });

  test('[common-t486] the env key of a field is the one of the config engine', () => {
    const project = editorProject({
      'package.json': PACKAGE,
      '.env': '',
      'src/config/x.config.ts': [
        "@Config(FQN.of('XConfig'), { prefix: 'X' })",
        'export class XConfig {',
        "  @Field('x') maxHTTPRetries!: number;",
        '}',
        '',
      ].join('\n'),
    });
    assert.deepEqual(project.diagnostics(editor, 'src/config/x.config.ts'), [
      `leyyo.env.missing: X_${keyOfName('maxHTTPRetries', 'upper-snake')} is required, but set in none of .env`,
    ]);
  });
});

describe('the entry module', () => {
  test('[common-t487] loads nothing of the core: only node:, its own folder and the pure key-name', () => {
    const dir = fileURLToPath(new URL('../src/editor/', import.meta.url));
    const imports = readdirSync(dir).flatMap((f) =>
      [
        ...readFileSync(`${dir}${f}`, 'utf8').matchAll(
          /^import (?!type )[^;]*? from '([^']+)';/gms,
        ),
      ].map((m) => m[1]),
    );
    const outside = imports.filter(
      (i) =>
        i !== undefined &&
        !i.startsWith('node:') &&
        !i.startsWith('./') &&
        i !== '../config/key-name.ts',
    );
    assert.deepEqual(outside, []);
    assert.ok(imports.includes('../config/key-name.ts'));
    const keyName = readFileSync(
      fileURLToPath(new URL('../src/config/key-name.ts', import.meta.url)),
      'utf8',
    );
    assert.deepEqual([...keyName.matchAll(/^import (?!type )/gm)], []);
  });
});
