import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { Field } from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';
import { Get, HttpApi, routePath, routesOf } from '@leyyo/common-http';

describe('route paths', () => {
  test('[common-t2031] parse reads fixed parts, parameters with and without a pattern, and a last wildcard', () => {
    testMatch.same(routePath.parse('/orders/:orderId(\\d+)/files/*path'), [
      { kind: 'fixed', text: 'orders' },
      { kind: 'param', name: 'orderId', pattern: '\\d+' },
      { kind: 'fixed', text: 'files' },
      { kind: 'wildcard', name: 'path' },
    ]);
    testMatch.same(routePath.parse('/a/:b/:name.json/'), [
      { kind: 'fixed', text: 'a' },
      { kind: 'param', name: 'b' },
      { kind: 'partial', text: ':name.json' },
    ]);
    assert.equal(routePath.plain('/orders/:orderId(\\d+)/*path'), '/orders/:orderId/*path');
  });

  test('[common-t2032] a pattern is matched against the whole value', () => {
    const [part] = routePath.parse('/:id(\\d{1,3}|me)');
    assert.ok(part !== undefined);
    const pattern = routePath.patternOf(part);
    assert.equal(pattern?.test('12'), true);
    assert.equal(pattern.test('me'), true);
    assert.equal(pattern.test('1234'), false);
    assert.equal(pattern.test('x12'), false);
    assert.equal(routePath.patternOf({ kind: 'param', name: 'id' }), undefined);
  });

  test('[common-t2033] problemOf names what is wrong with a path', () => {
    for (const sound of [
      '',
      '/',
      '/orders',
      '/orders/',
      '/orders/:id',
      '/:id(\\d+)',
      '/files/*path',
    ]) {
      assert.equal(routePath.problemOf(sound), undefined, sound);
    }
    for (const wrong of [
      'orders',
      '/orders//x',
      '/orders/x y',
      '/files/*',
      '/files/*path/more',
      '/files/*1',
      '/:id(\\d+)x',
      '/:id((a+)+)',
      '/:id(a/b)',
      '/:id([a-)',
      '/:id((a)\\1)',
      `/:id(${'a'.repeat(101)})`,
      '/orders/{id}',
    ]) {
      assert.equal(typeof routePath.problemOf(wrong), 'string', wrong);
    }
  });

  test('[common-t2034] a route decorator takes them: the names are parameters, a wrong path is refused', () => {
    @HttpApi('/files')
    class Files {
      @Get('/:bucket([a-z]+)/*path')
      read(input: FilesInput): number {
        return input.path.length;
      }
    }
    class FilesInput {
      @Field('leyyo.core.PlainText')
      bucket!: string;
      @Field('leyyo.core.PlainText')
      path!: string;
    }
    const [route] = routesOf(Files);
    testMatch.same(route?.params, ['bucket', 'path']);
    testMatch.same(route?.partialParams, []);
    assert.equal(
      testTool.codeOf(() => Get('/files/*path/meta')),
      'leyyo.http.invalid-path',
    );
    assert.equal(
      testTool.codeOf(() => Get('/:id((a+)+)')),
      'leyyo.http.invalid-path',
    );
  });
});
