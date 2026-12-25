import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  classOfNode,
  Dto,
  Field,
  fieldsOf,
  Fqn,
  IntersectionType,
  MergePatchType,
  OmitType,
  PartialType,
  PickType,
  packageAssets,
  registry,
  RequiredType,
  typeRecords,
  defineValidator,
  type AnyClass,
  type TypeRecord,
} from '@leyyo/core';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const def = registry.define<string, 'field'>({
  fqn: 'derived.test.Mark',
  targets: ['field'],
  inherit: 'inherit',
});
const Mark = def.factory((name: string) => def.decorate(name));
const onceDef = registry.define({ fqn: 'derived.test.Once', targets: ['field'], inherit: 'none' });
const Once = onceDef.factory(() => onceDef.decorate());
const classDef = registry.define<string, 'class'>({
  fqn: 'derived.test.Named',
  targets: ['class'],
});
const Named = classDef.factory((name: string) => classDef.decorate(name));
const Short = defineValidator({
  fqn: 'derived.test.Short',
  message: 'Short',
  check: (value) => (typeof value === 'string' && value.length > 3 ? {} : undefined),
});
const Given = defineValidator({
  fqn: 'derived.test.Given',
  message: 'Given',
  runOnEmpty: true,
  check: (value) => (value === undefined ? {} : undefined),
});

@Fqn('derived.test.Order')
@Named('order')
@Dto()
class Order {
  @Field('string')
  id!: string;

  @Field('string')
  @Mark('note')
  @Once()
  @Short()
  note!: string;

  @Field('number')
  @Mark('total')
  total!: number;
}

@Fqn('derived.test.Customer')
@Dto()
class Customer {
  @Field('string')
  @Mark('phone')
  phone!: string;
}

/** The marks of a class as `field:mark`. */
const marksOf = (cls: AnyClass): string[] =>
  registry.decoratorsOf(cls, { def }).map((e) => `${String(e.member)}:${String(e.options)}`);

const roots: string[] = [];

/** Makes `types` the records of the application's `assets/leyyo/types.json`. */
function useRecords(types: Readonly<Record<string, TypeRecord>>): void {
  const dir = mkdtempSync(join(tmpdir(), 'leyyo-derived-'));
  roots.push(dir);
  mkdirSync(join(dir, 'leyyo'), { recursive: true });
  writeFileSync(
    join(dir, 'leyyo', 'types.json'),
    JSON.stringify({ version: 1, package: { name: 'app' }, packages: {}, types }),
  );
  packageAssets.useAppDir(dir);
  typeRecords.$testReset();
}

describe('decorators of the properties of derived types', () => {
  afterEach(() => {
    packageAssets.$testReset();
    typeRecords.$testReset();
    for (const dir of roots.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('[common-t2222] every mapped type keeps the decorators of the fields it has', () => {
    const both = ['note:note', 'total:total'];
    assert.deepEqual(marksOf(PartialType(Order)), both);
    assert.deepEqual(marksOf(RequiredType(Order)), both);
    assert.deepEqual(marksOf(MergePatchType(Order)), both);
    assert.deepEqual(marksOf(PickType(Order, ['id', 'note'])), ['note:note']);
    assert.deepEqual(marksOf(OmitType(Order, ['note'])), ['total:total']);
    assert.deepEqual(marksOf(IntersectionType(Order, Customer)), [...both, 'phone:phone']);
    assert.deepEqual(marksOf(PartialType(PickType(Order, ['total']))), ['total:total']);
  });

  test('[common-t2223] a subclass of a mapped type has them as well as its own', () => {
    class PatchOrder extends PartialType(Order) {
      @Field('string')
      @Mark('own')
      override note?: string;
    }
    assert.deepEqual(marksOf(PatchOrder), ['note:note', 'total:total', 'note:own']);
    assert.deepEqual(
      registry.decoratorsOf(PatchOrder, { def, member: 'total' }).map((e) => e.options),
      ['total'],
    );
  });

  test('[common-t2224] the decorators of the class do not come along, nor those that are not inherited', () => {
    const picked = PickType(Order, ['note']);
    assert.deepEqual(registry.decoratorsOf(picked, { def: classDef }), []);
    assert.deepEqual(registry.decoratorsOf(picked, { def: onceDef }), []);
    class PatchOrder extends PartialType(Order) {
      @Field('string')
      extra?: string;
    }
    new PatchOrder();
    assert.deepEqual(registry.classesBy(classDef), [Order]);
  });

  test('[common-t2225] the fields of a mapped type stay as it says: no rule runs twice', () => {
    const [, note] = fieldsOf(PartialType(Order));
    assert.equal(note?.validators.length, 1);
    assert.equal(note.name, 'note');
  });

  test('[common-t2226] an interface that extends a class keeps the decorators and the rules of its fields', () => {
    @Fqn('derived.test.Rental')
    @Dto()
    class Rental {
      @Field('string')
      @Mark('code')
      @Short()
      code!: string;

      @Field('string')
      @Mark('branch')
      @Given()
      branch!: string;
    }
    useRecords({
      'derived.test.Rental': { fields: { code: { type: 'string' }, branch: { type: 'string' } } },
      'derived.test.RentalRow': { extends: ['derived.test.Rental'] },
      'derived.test.RentalCode': { extends: ["Omit<derived.test.Rental, 'branch'>"] },
      'derived.test.RentalPatch': { extends: ['Partial<derived.test.Rental>'] },
    });
    const cls = (name: string): AnyClass =>
      classOfNode({ kind: 'ref', name: `derived.test.${name}`, args: [] }) as AnyClass;
    assert.deepEqual(marksOf(cls('RentalRow')), ['code:code', 'branch:branch']);
    assert.deepEqual(marksOf(cls('RentalCode')), ['code:code']);
    assert.deepEqual(marksOf(cls('RentalPatch')), ['code:code', 'branch:branch']);
    const rulesOf = (name: string): string[] =>
      fieldsOf(cls(name)).flatMap((f) => f.validators.map((v) => `${f.name}:${v.spec.fqn}`));
    const [short, given] = ['code:derived.test.Short', 'branch:derived.test.Given'];
    assert.deepEqual(rulesOf('RentalRow'), [short, given]);
    // As with `PartialType`: a field that may be left out has no required rule.
    assert.deepEqual(rulesOf('RentalPatch'), [short]);
    assert.deepEqual(rulesOf('RentalCode'), [short]);
    assert.equal(fieldsOf(Rental).length, 2);
  });

  test('[common-t2227] records that extend each other in a circle each have the decorators of all', () => {
    useRecords({
      'derived.test.Order': { fields: {} },
      'derived.test.A': { extends: ['derived.test.B'] },
      'derived.test.B': { extends: ['derived.test.C', "Pick<derived.test.Order, 'note'>"] },
      'derived.test.C': { extends: ['derived.test.A'] },
    });
    for (const name of ['A', 'B', 'C', 'A']) {
      const cls = classOfNode({ kind: 'ref', name: `derived.test.${name}`, args: [] });
      assert.deepEqual(marksOf(cls as AnyClass), ['note:note'], name);
    }
  });
});
