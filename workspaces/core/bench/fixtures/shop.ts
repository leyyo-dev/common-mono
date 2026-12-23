// What the benches of the core measure: a host of five handlers over a DTO of six fields, as the
// resources of the server benches (leyyo/server-mono, `bench/fixtures/shop.ts`) have, on the
// core's own decorators. Only bench files import this file.
import {
  defineAslRules,
  defineEndpoint,
  defineHost,
  Field,
  Input,
  NoInput,
  Output,
  token,
} from '@leyyo/core';

const hostDef = defineHost({ fqn: 'core-bench.Host', context: 'http' });
const Host = hostDef.factory(() => hostDef.decorate());
const runDef = defineEndpoint<string>({ fqn: 'core-bench.Run', context: 'http' });
const Run = runDef.factory((path: string) => runDef.decorate(path));

/** The fields a server writes of its call (`httpCall` of `@leyyo/server`). */
export interface BenchCallFields {
  readonly method: string;
  readonly route: string;
  readonly path: string;
}

/** A rule set as a transport has for its call: three texts, written with one `setAll`. */
export const benchCall = defineAslRules<BenchCallFields>('core-bench.Call', {
  method: { type: 'leyyo.core.PlainText', kinds: ['http'], attribute: 'http.request.method' },
  route: { type: 'leyyo.core.PlainText', kinds: ['http'], attribute: 'http.route' },
  path: { type: 'leyyo.core.PlainText', kinds: ['http'], attribute: 'url.path' },
});

/** The tokens a server keeps its request and its answer under, in the handler context. */
export const BENCH_REQUEST = token<object>('core-bench.Request');
export const BENCH_CALL_REQUEST = token<object>('core-bench.CallRequest');
export const BENCH_RESPONSE = token<object>('core-bench.Response');

/** A part of the shop: six fields. */
class PartDto {
  @Field('leyyo.core.Integer')
  id!: number;
  @Field('leyyo.core.PlainText')
  name!: string;
  @Field('leyyo.core.PlainText')
  brand!: string;
  @Field('leyyo.core.Integer')
  stock!: number;
  @Field('leyyo.core.Integer')
  priceCents!: number;
  @Field('boolean')
  isActive!: boolean;
}

const FIRST = { id: 1, name: 'part 1', brand: 'leyyo', stock: 0, priceCents: 1990, isActive: true };

type AnyHost = new () => object;

/** The members of a host of `defineHosts`, in the order they are compiled. */
export const MEMBERS: readonly string[] = ['list', 'one', 'create', 'change', 'remove'];

/** A host of five handlers, decorated at the call: new classes each time. */
function defineOne(): AnyHost {
  class IdDto {
    @Field('leyyo.core.Integer')
    id!: number;
  }

  class NewDto {
    @Field('leyyo.core.PlainText')
    name!: string;
    @Field('leyyo.core.PlainText')
    brand!: string;
    @Field('leyyo.core.Integer')
    stock!: number;
    @Field('leyyo.core.Integer')
    priceCents!: number;
    @Field('boolean')
    isActive!: boolean;
  }

  class ChangeDto {
    @Field('leyyo.core.Integer')
    id!: number;
    @Field('leyyo.core.PlainText | undefined')
    name?: string;
    @Field('leyyo.core.Integer | undefined')
    stock?: number;
  }

  @Host()
  class PartHost {
    @Run('/')
    @NoInput()
    @Output('List<leyyo.core.Integer>')
    list(): number[] {
      return [1, 2, 3];
    }

    @Run('/:id')
    @Input(IdDto)
    @Output(PartDto)
    one(input: IdDto): PartDto {
      return { ...FIRST, id: input.id };
    }

    @Run('/new')
    @Input(NewDto)
    @Output(PartDto)
    create(input: NewDto): PartDto {
      return {
        id: 11,
        name: input.name,
        brand: input.brand,
        stock: input.stock,
        priceCents: input.priceCents,
        isActive: input.isActive,
      };
    }

    @Run('/change/:id')
    @Input(ChangeDto)
    @Output(PartDto)
    change(input: ChangeDto): PartDto {
      return { ...FIRST, id: input.id, name: input.name ?? 'part' };
    }

    @Run('/remove/:id')
    @Input(IdDto)
    @Output('undefined')
    remove(): void {
      return undefined;
    }
  }
  return PartHost;
}

/** `count` hosts of five handlers each. */
export function defineHosts(count: number): AnyHost[] {
  return Array.from({ length: count }, () => defineOne());
}
