import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  appGraph,
  catalog,
  Container,
  defineEnricher,
  defineUnit,
  Fqn,
  inject,
  Injectable,
  token,
} from '@leyyo/core';
import { testMatch } from '@leyyo/core/testing';

afterEach(() => {
  catalog.$testReset();
});

const stampDef = defineEnricher({ fqn: 'graph-test.Stamp', contexts: ['http'] });
const Stamp = stampDef.factory(() => stampDef.decorate());
const PRICE_LIST = token<readonly number[]>('graph-test.PriceList');

@Fqn('graph-test.Prices')
@Injectable()
class Prices {}

@Fqn('graph-test.Orders')
@Injectable()
class Orders {
  readonly prices = inject(Prices);
  readonly list = inject(PRICE_LIST);

  @Stamp()
  create(): void {
    return undefined;
  }
}

describe('appGraph (common-151)', () => {
  test('[common-t1929] gives the providers, what they inject, the middleware on them, the units and what a contributor adds', () => {
    const container = new Container({ classes: [Orders, Prices] });
    container.provide(PRICE_LIST, { useValue: [1, 2] });
    container.get(Orders);
    defineUnit('graph-test.ReportsUnit', {
      entries: { 'graph-test.ReportSocket': () => Promise.resolve() },
    });
    const remove = appGraph.contribute((builder, given) => {
      assert.equal(given, container);
      builder.edge({
        from: builder.node('route', 'POST /orders'),
        to: builder.keyNode(Orders),
        kind: 'serves',
      });
    });
    const graph = JSON.parse(JSON.stringify(appGraph.of(container))) as ReturnType<
      typeof appGraph.of
    >;
    testMatch.same(
      [...graph.nodes].map((n) => n.id).sort(),
      [
        'entry:graph-test.ReportSocket',
        'middleware:graph-test.Stamp',
        'provider:graph-test.Orders',
        'provider:Token(graph-test.PriceList)',
        'provider:graph-test.Prices',
        'route:POST /orders',
        'unit:graph-test.ReportsUnit',
      ].sort(),
    );
    testMatch.same(
      graph.edges.map((e) => [e.from, e.kind, e.to, e.member ?? '']),
      [
        ['provider:graph-test.Orders', 'injects', 'provider:graph-test.Prices', ''],
        ['provider:graph-test.Orders', 'injects', 'provider:Token(graph-test.PriceList)', ''],
        ['provider:graph-test.Orders', 'uses', 'middleware:graph-test.Stamp', 'create'],
        ['unit:graph-test.ReportsUnit', 'contains', 'entry:graph-test.ReportSocket', ''],
        ['route:POST /orders', 'serves', 'provider:graph-test.Orders', ''],
      ],
    );
    remove();
    assert.ok(!appGraph.of(container).nodes.some((n) => n.kind === 'route'));
  });

  test('[common-t1930] toMermaid draws a flowchart with one shape per kind and labelled edges', () => {
    const mermaid = appGraph.toMermaid({
      nodes: [
        { id: 'provider:a.Orders', kind: 'provider', label: 'a.Orders' },
        { id: 'middleware:a.Stamp', kind: 'middleware', label: 'a.Stamp' },
        { id: 'route:GET /say "hi"', kind: 'route', label: 'GET /say "hi"' },
      ],
      edges: [
        { from: 'provider:a.Orders', to: 'middleware:a.Stamp', kind: 'uses', member: 'create' },
        { from: 'route:GET /say "hi"', to: 'provider:a.Orders', kind: 'serves' },
      ],
    });
    assert.equal(
      mermaid,
      [
        'flowchart LR',
        '  n0["a.Orders"]',
        '  n1{{"a.Stamp"}}',
        '  n2(["GET /say #quot;hi#quot;"])',
        '  n0 -->|uses create| n1',
        '  n2 -->|serves| n0',
        '',
      ].join('\n'),
    );
  });
});
