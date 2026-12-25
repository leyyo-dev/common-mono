import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'vitest';
import { Input, packageAssets, typeRecords, type TypeRecord } from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';
import { contract, HttpApi, inputShapes, Post, routesOf } from '@leyyo/common-http';

const string = { type: 'string' };

const TYPES: Readonly<Record<string, TypeRecord>> = {
  'velo.shape.Cart': {
    fields: {
      orderId: string,
      tenant: { type: 'string', source: { from: 'header', name: 'Tenant-Id' } },
      cartId: { type: 'string', source: { from: 'cookie', name: 'Cart' } },
      status: string,
    },
  },
  'velo.shape.Create': {
    extends: ["Omit<velo.shape.Cart, 'status'>"],
    fields: { coupon: string },
  },
  'velo.shape.Change': { extends: ["Partial<Pick<velo.shape.Cart, 'tenant' | 'status'>>"] },
  'velo.shape.CartAlias': { alias: 'velo.shape.Cart' },
  'velo.shape.FromAlias': { extends: ['velo.shape.CartAlias'], fields: { coupon: string } },
  'velo.shape.OmitAlias': { alias: "Omit<velo.shape.Cart, 'cartId' | 'status'>" },
  'velo.shape.Both': { alias: 'velo.shape.OmitAlias & velo.shape.Coupon' },
  'velo.shape.Coupon': { fields: { coupon: string } },
  'velo.shape.Either': { alias: 'velo.shape.Cart | velo.shape.Coupon' },
  'velo.shape.Merge': { alias: 'MergePatch<velo.shape.Cart>' },
  'velo.shape.PartialMerge': { alias: 'Partial<velo.shape.Merge>' },
  'velo.shape.Loop': { alias: 'velo.shape.Loop' },
  'velo.shape.Lost': { extends: ['MergePatch<velo.shape.Cart>'] },
};

let dir = '';

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'leyyo-shape-parents-'));
  mkdirSync(join(dir, 'leyyo'));
  writeFileSync(
    join(dir, 'leyyo', 'types.json'),
    JSON.stringify({ version: 1, package: { name: 'app' }, packages: {}, types: TYPES }),
  );
  packageAssets.useAppDir(dir);
  typeRecords.$testReset();
});

afterEach(() => {
  packageAssets.$testReset();
  typeRecords.$testReset();
  rmSync(dir, { recursive: true, force: true });
});

/** The input shape of a route `POST /:orderId` whose input is the given type. */
function shapeOf(type: string) {
  @HttpApi('/carts')
  class CartApi {
    @Post('/:orderId')
    @Input(type)
    save(input: unknown): Promise<void> {
      return contract(input);
    }
  }
  const [route] = routesOf(CartApi);
  assert.ok(route !== undefined);
  const { kind, name, sources } = inputShapes.of(route);
  return {
    kind,
    name,
    by: Object.fromEntries(sources.map((s) => [s.field, `${s.source}:${s.key}`])),
  };
}

describe('the input shape of a recorded type and its parents', () => {
  test('[common-t2198] utility types and aliases in extends give their fields, with their headers and cookies', () => {
    testMatch.same(shapeOf('velo.shape.Create'), {
      kind: 'fields',
      name: 'velo.shape.Create',
      by: {
        orderId: 'path:orderId',
        tenant: 'header:tenant-id',
        cartId: 'cookie:Cart',
        coupon: 'body:coupon',
      },
    });
    testMatch.same(shapeOf('velo.shape.Change').by, {
      tenant: 'header:tenant-id',
      status: 'body:status',
    });
    testMatch.same(shapeOf('velo.shape.FromAlias').by, {
      orderId: 'path:orderId',
      tenant: 'header:tenant-id',
      cartId: 'cookie:Cart',
      status: 'body:status',
      coupon: 'body:coupon',
    });
  });

  test('[common-t2199] an alias of a type with fields is an input with these fields', () => {
    testMatch.same(shapeOf('velo.shape.Both'), {
      kind: 'fields',
      name: 'velo.shape.Both',
      by: { orderId: 'path:orderId', tenant: 'header:tenant-id', coupon: 'body:coupon' },
    });
    testMatch.same(shapeOf('velo.shape.CartAlias').by['tenant'], 'header:tenant-id');
  });

  test('[common-t2200] a type whose fields are not one list stays a value; a parent without fields is told', () => {
    for (const name of ['Either', 'Merge', 'PartialMerge', 'Loop', 'Unknown']) {
      testMatch.same(
        shapeOf(`velo.shape.${name}`),
        { kind: 'value', name: undefined, by: {} },
        name,
      );
    }
    assert.equal(
      testTool.codeOf(() => shapeOf('velo.shape.Lost')),
      'leyyo.core.types.parent-without-fields',
    );
  });
});
