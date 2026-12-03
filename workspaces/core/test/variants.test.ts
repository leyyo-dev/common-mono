import { afterEach, describe, test } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import {
  DeveloperError,
  Discriminator,
  DiscriminatorKeys,
  Field,
  Fqn,
  Infer,
  packageAssets,
  typeRecords,
  fieldsOf,
  parseInput,
  serialize,
  registry,
  ValidationError,
  parseType,
  refType,
  variantResolver,
  variants,
  type VariantField,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

afterEach(() => {
  variants.$testReset();
  registry.$testUnlock();
});

/** The paths of the problems of a validation error. */
function pathsOf(run: () => unknown): readonly string[] {
  const error = testTool.errorOf(run);
  assert.ok(error instanceof ValidationError);
  return error.items.map((i) => String((i as { params: Record<string, unknown> }).params['path']));
}

/** The code of the developer error a parse throws. */
function codeOf(run: () => unknown): string | undefined {
  const error = testTool.errorOf(run);
  return error instanceof DeveloperError ? error.code : undefined;
}

@Fqn('velo.var.Car')
class Car {
  @Field("'car'")
  type = 'car' as const;
  @Field('string')
  model!: string;
}

@Fqn('velo.var.Truck')
class Truck {
  @Field("'truck'")
  type = 'truck' as const;
  @Field('number')
  load!: number;
}

@Fqn('velo.var.Bus')
class Bus {
  @Field('number')
  passengers!: number;
}

@Fqn('velo.var.Van')
class Van {
  @Field('number')
  capacity!: number;
}

@Fqn('velo.var.Plain')
class Plain {
  @Field('string')
  model!: string;
}

describe('by a field', () => {
  test('[common-t1130] the members’ own literal fields pick the member; its rules run', () => {
    class Garage {
      @Field('velo.var.Car | velo.var.Truck')
      vehicle!: Car | Truck;
    }
    const garage = parseInput<Garage>({ vehicle: { type: 'truck', load: 3, model: 'x' } }, Garage);
    assert.ok(garage.vehicle instanceof Truck);
    testMatch.same(
      pathsOf(() => parseInput({ vehicle: { type: 'truck' } }, Garage)),
      ['$.vehicle.load'],
    );
    testMatch.same(
      pathsOf(() => parseInput({ vehicle: { type: 'ship' } }, Garage)),
      ['$.vehicle.type'],
    );
  });

  test('[common-t1131] variants.define gives the value of a type with no such field', () => {
    variants.define('kind', ['bus', 'van'], { bus: Bus, van: Van });
    class Depot {
      @Field('velo.var.Bus | velo.var.Van')
      vehicle!: Bus | Van;
    }
    // The field is common to both; it wins over the keys each has.
    testMatch.same(
      pathsOf(() => parseInput({ vehicle: { capacity: 3 } }, Depot)),
      ['$.vehicle.kind'],
    );
    assert.ok(
      parseInput<Depot>({ vehicle: { kind: 'van', capacity: 3 } }, Depot).vehicle instanceof Van,
    );
    testMatch.same(variants.of(Bus), [{ field: 'kind', value: 'bus' }]);
  });

  test('[common-t1132] a list of values must be mapped completely', () => {
    assert.equal(
      codeOf(() => {
        variants.define('kind', ['bus', 'van'], { bus: Bus });
      }),
      'leyyo.core.variants.incomplete',
    );
  });

  test('[common-t1133] two values of one field for a type are a conflict', () => {
    variants.define('kind', undefined, { bus: Bus });
    assert.equal(
      codeOf(() => {
        variants.define('kind', undefined, { coach: Bus });
      }),
      'leyyo.core.variants.conflict',
    );
  });

  test('[common-t1134] a rule against the member’s own literal field is a developer error', () => {
    variants.define('type', undefined, { sedan: Car });
    class Lot {
      @Field('velo.var.Car | velo.var.Truck')
      vehicle!: Car | Truck;
    }
    assert.equal(
      codeOf(() => parseInput({ vehicle: { type: 'car' } }, Lot)),
      'leyyo.core.variants.structure',
    );
  });

  test('[common-t1318] the error names the union, the member’s field and what does not fit', () => {
    variants.define('type', undefined, { sedan: Car });
    class Yard {
      @Field('velo.var.Car | velo.var.Truck')
      vehicle!: Car | Truck;
    }
    const error = testTool.errorOf(() => parseInput({ vehicle: { type: 'car' } }, Yard));
    assert.ok(error instanceof DeveloperError);
    assert.match(
      error.message,
      /^The rule of .+ does not fit velo\.var\.Car\.type: it does not allow "sedan"$/,
    );
    testMatch.like(error.params, {
      type: 'velo.var.Car',
      field: 'type',
      problem: 'it does not allow "sedan"',
    });
  });

  test('[common-t1135] discriminatorOf tells how a union picks', () => {
    const [field] = fieldsOf(
      class {
        @Field('velo.var.Car | velo.var.Truck')
        vehicle!: Car | Truck;
      },
    );
    const found = field === undefined ? undefined : variants.discriminatorOf(field.node);
    assert.ok(found?.by === 'field');
    testMatch.same([found.field, [...found.members.keys()]], ['type', ['car', 'truck']]);
  });
});

describe('by keys', () => {
  test('[common-t1136] a required field only one member has picks it; none or two fail the input', () => {
    class Yard {
      @Field('velo.var.Bus | velo.var.Van')
      vehicle!: Bus | Van;
    }
    assert.ok(parseInput<Yard>({ vehicle: { passengers: 9 } }, Yard).vehicle instanceof Bus);
    testMatch.same(
      pathsOf(() => parseInput({ vehicle: {} }, Yard)),
      ['$.vehicle'],
    );
    testMatch.same(
      pathsOf(() => parseInput({ vehicle: { passengers: 1, capacity: 2 } }, Yard)),
      ['$.vehicle'],
    );
  });

  test('[common-t1137] a member without a key of its own cannot be told apart', () => {
    class Bad {
      @Field('velo.var.Car | velo.var.Plain')
      vehicle!: Car | Plain;
    }
    assert.equal(
      codeOf(() => parseInput({ vehicle: { model: 'x' } }, Bad)),
      'leyyo.core.variants.indistinct',
    );
  });

  test('[common-t1138] variants.defineKeys gives each type its key in every union', () => {
    variants.defineKeys({ passengers: Bus, capacity: Bus });
    assert.equal(
      codeOf(() => {
        variants.defineKeys({ passengers: Van });
      }),
      'leyyo.core.variants.conflict',
    );
    testMatch.same(variants.of(Bus), [{ key: 'passengers' }, { key: 'capacity' }]);
  });
});

describe('at one field', () => {
  test('[common-t1139] @Discriminator names the field among several common ones', () => {
    variants.define('kind', undefined, { car: Car, truck: Truck });
    class Twice {
      @Field('velo.var.Car | velo.var.Truck')
      vehicle!: Car | Truck;
    }
    assert.equal(
      codeOf(() => parseInput({ vehicle: { type: 'car' } }, Twice)),
      'leyyo.core.variants.ambiguous',
    );
    class Named {
      @Field('velo.var.Car | velo.var.Truck')
      @Discriminator('kind')
      vehicle!: Car | Truck;
    }
    assert.ok(
      parseInput<Named>({ vehicle: { kind: 'car', type: 'car', model: 'm' } }, Named)
        .vehicle instanceof Car,
    );
  });

  test('[common-t1140] the map of @Discriminator gives values; one that differs from a rule fails', () => {
    class Mapped {
      @Field('velo.var.Bus | velo.var.Van')
      @Discriminator('kind', { b: Bus, v: 'velo.var.Van' })
      vehicle!: Bus | Van;
    }
    assert.ok(
      parseInput<Mapped>({ vehicle: { kind: 'v', capacity: 1 } }, Mapped).vehicle instanceof Van,
    );
    variants.define('kind', undefined, { bus: Bus });
    class Clash {
      @Field('velo.var.Bus | velo.var.Van')
      @Discriminator('kind', { b: Bus, v: Van })
      vehicle!: Bus | Van;
    }
    assert.equal(
      codeOf(() => parseInput({ vehicle: { kind: 'b' } }, Clash)),
      'leyyo.core.variants.conflict',
    );
  });

  test('[common-t1141] @DiscriminatorKeys gives the keys at one field', () => {
    class Keyed {
      @Field('velo.var.Car | velo.var.Truck')
      @DiscriminatorKeys({ model: Car, load: Truck })
      vehicle!: Car | Truck;
    }
    assert.ok(
      parseInput<Keyed>({ vehicle: { type: 'truck', load: 1 } }, Keyed).vehicle instanceof Truck,
    );
  });

  test('[common-t1142] a discriminator on a field without a union of object types fails', () => {
    class Lone {
      @Field('string')
      @Discriminator('kind')
      name!: string;
    }
    assert.equal(
      codeOf(() => fieldsOf(Lone)[0]?.node),
      'leyyo.core.variants.no-union',
    );
  });
});

describe('the start', () => {
  test('[common-t1143] check finds a broken union before the first call; a late rule is refused', () => {
    @Fqn('velo.var.Broken')
    class Broken {
      @Field('velo.var.Car | velo.var.Plain')
      vehicle!: Car | Plain;
    }
    assert.equal(typeof Broken, 'function');
    assert.equal(
      codeOf(() => {
        variants.check();
      }),
      'leyyo.core.variants.indistinct',
    );
    registry.lock();
    const late = testTool.errorOf(() => {
      variants.defineKeys({ wheels: Bus });
    });
    assert.ok(late instanceof DeveloperError);
    assert.equal(late.code, 'leyyo.core.variants.late');
  });
});

describe('from type records', () => {
  test('[common-t1144] the discriminator of Discriminated<> in a record applies like @Discriminator', () => {
    const dir = mkdtempSync(join(tmpdir(), 'leyyo-variants-'));
    mkdirSync(join(dir, 'leyyo'));
    writeFileSync(
      join(dir, 'leyyo', 'types.json'),
      JSON.stringify({
        version: 1,
        package: { name: 'app' },
        types: {
          'velo.var.Garage': {
            fields: {
              vehicle: {
                type: 'velo.var.Bus | velo.var.Van',
                discriminator: {
                  field: 'kind',
                  map: { b: 'velo.var.Bus', v: 'velo.var.Van' },
                },
              },
            },
          },
        },
      }),
    );
    packageAssets.useAppDir(dir);
    typeRecords.$testReset();
    try {
      @Infer()
      @Fqn('velo.var.Garage')
      class Garage {
        vehicle!: Bus | Van;
      }
      assert.ok(
        parseInput<Garage>({ vehicle: { kind: 'v', capacity: 2 } }, Garage).vehicle instanceof Van,
      );
      testMatch.same(
        pathsOf(() => parseInput({ vehicle: { kind: 'x' } }, Garage)),
        ['$.vehicle.kind'],
      );
    } finally {
      packageAssets.$testReset();
      typeRecords.$testReset();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('a field on the wire only', () => {
  test('[common-t1145] the field stays in the input and is written into the output', () => {
    variants.define('kind', undefined, { bus: Bus, van: Van });
    class Depot {
      @Field('velo.var.Bus | velo.var.Van')
      vehicle!: Bus | Van;
    }
    const depot = parseInput<Depot>({ vehicle: { kind: 'van', capacity: 3 } }, Depot);
    testMatch.same(serialize(depot.vehicle), { capacity: 3, kind: 'van' });
    const made = new Bus();
    made.passengers = 9;
    testMatch.same(serialize(made), { passengers: 9, kind: 'bus' });
  });
});

describe('the resolver alone', () => {
  test('[common-t1146] resolves members from their fields and the rules, without classes', () => {
    const member = (name: string, fields: Record<string, VariantField>) => ({
      node: refType(name),
      fields: new Map(Object.entries(fields)),
    });
    const rules = { values: new Map(), keys: new Map() };
    const found = variantResolver.resolve(
      parseType('x.Car | x.Bus'),
      [
        member('x.Car', { type: { isOptional: false, literals: ['car'] } }),
        member('x.Bus', { passengers: { isOptional: false, literals: undefined } }),
      ],
      rules,
    );
    assert.ok(found.by === 'key');
    testMatch.same([...found.keys.keys()], ['type', 'passengers']);
    assert.equal(
      codeOf(() =>
        variantResolver.resolve(
          parseType('x.Car | x.Van'),
          [
            member('x.Car', { model: { isOptional: false, literals: undefined } }),
            member('x.Van', { model: { isOptional: false, literals: undefined } }),
          ],
          rules,
        ),
      ),
      'leyyo.core.variants.indistinct',
    );
  });
});

describe('boolean literals', () => {
  test('[common-t1571] the resolver tells { ok: true; body } from { ok: false } by ok alone', () => {
    const member = (name: string, fields: Record<string, VariantField>) => ({
      node: refType(name),
      fields: new Map(Object.entries(fields)),
    });
    const found = variantResolver.resolve(
      parseType('x.Done | x.Failed'),
      [
        member('x.Done', {
          ok: { isOptional: false, literals: [true] },
          body: { isOptional: false, literals: undefined },
        }),
        // No field of its own: the keys alone could not pick it.
        member('x.Failed', { ok: { isOptional: false, literals: [false] } }),
      ],
      { values: new Map(), keys: new Map() },
    );
    assert.ok(found.by === 'field');
    assert.equal(found.field, 'ok');
    testMatch.same(
      [...found.members].map(([value, node]) => [value, node.kind === 'ref' ? node.name : '']),
      [
        [true, 'x.Done'],
        [false, 'x.Failed'],
      ],
    );
  });

  test('[common-t1572] the input picks the member by a boolean field; a text "true" is no match', () => {
    @Fqn('velo.var.Done')
    class Done {
      @Field('true')
      ok = true as const;
      @Field('number')
      body!: number;
    }
    @Fqn('velo.var.Failed')
    class Failed {
      @Field('false')
      ok = false as const;
    }
    class Answer {
      @Field('velo.var.Done | velo.var.Failed')
      answer!: Done | Failed;
    }
    assert.ok(parseInput<Answer>({ answer: { ok: true, body: 2 } }, Answer).answer instanceof Done);
    assert.ok(parseInput<Answer>({ answer: { ok: false } }, Answer).answer instanceof Failed);
    testMatch.same(
      pathsOf(() => parseInput({ answer: { ok: true } }, Answer)),
      ['$.answer.body'],
    );
    testMatch.same(
      pathsOf(() => parseInput({ answer: { ok: 'true' } }, Answer)),
      ['$.answer.ok'],
    );
  });
});

describe('type aliases', () => {
  test('[common-t1147] a record of type X = Discriminated<...> picks by its map', () => {
    const dir = mkdtempSync(join(tmpdir(), 'leyyo-variants-'));
    mkdirSync(join(dir, 'leyyo'));
    writeFileSync(
      join(dir, 'leyyo', 'types.json'),
      JSON.stringify({
        version: 1,
        package: { name: 'app' },
        types: {
          'velo.var.Vehicle': {
            alias: 'velo.var.Bus | velo.var.Van',
            discriminator: { field: 'kind', map: { b: 'velo.var.Bus', v: 'velo.var.Van' } },
          },
        },
      }),
    );
    packageAssets.useAppDir(dir);
    typeRecords.$testReset();
    try {
      class Lot {
        @Field('velo.var.Vehicle')
        vehicle!: Bus | Van;
      }
      assert.ok(
        parseInput<Lot>({ vehicle: { kind: 'b', passengers: 3 } }, Lot).vehicle instanceof Bus,
      );
      testMatch.same(
        pathsOf(() => parseInput({ vehicle: { kind: 'x' } }, Lot)),
        ['$.vehicle.kind'],
      );
    } finally {
      packageAssets.$testReset();
      typeRecords.$testReset();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
