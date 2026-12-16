import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { DeveloperError, Field, Fqn, registry, variants } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

// A file of its own: the registry is global to a test file, and the start's checks here must see
// no class but these.

afterEach(() => {
  variants.$testReset();
});

@Fqn('mot.var.Car')
class Car {
  @Field('string')
  model!: string;
}

@Fqn('mot.var.Plain')
class Plain {
  @Field('string')
  model!: string;
}

describe('classes with only member decorators', () => {
  test('[common-t1957] the variants check sees a DTO of only @Field members once an instance of it is made', () => {
    class Unmarked {
      @Field('mot.var.Car | mot.var.Plain')
      vehicle!: Car | Plain;
    }
    // Never made: no class decorator links it, so the check does not know it yet.
    variants.check();
    assert.equal(registry.classesBy(Field).includes(Unmarked), false);
    assert.ok(new Unmarked() instanceof Unmarked);
    const error = testTool.errorOf(() => {
      variants.check();
    });
    assert.ok(error instanceof DeveloperError);
    assert.equal(error.code, 'leyyo.core.variants.indistinct');
  });
});
