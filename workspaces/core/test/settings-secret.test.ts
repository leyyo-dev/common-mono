import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import { Field, Secret, Settings, settings } from '@leyyo/core';

afterEach(() => {
  settings.$testReset();
});

describe('secrets', () => {
  test('[common-t1007] settings hold no secrets; they belong to @Config', () => {
    @Settings('test.settings.WithSecret')
    class WithSecret {
      @Field('leyyo.core.PlainText')
      @Secret()
      token = 'x';
    }
    assert.throws(
      () => settings.get(WithSecret),
      testMatch.error({ code: 'leyyo.core.settings.secret' }),
    );
  });
});
