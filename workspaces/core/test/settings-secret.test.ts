import { afterEach, describe, expect, it } from 'vitest';
import { Field, Secret, Settings, settings } from '@leyyo/core';

afterEach(() => {
  settings.$testReset();
});

describe('[31.1] secrets', () => {
  it('[31.1.1] settings hold no secrets; they belong to @Config', () => {
    @Settings('test.settings.WithSecret')
    class WithSecret {
      @Field('text') @Secret() token = 'x';
    }
    expect(() => settings.get(WithSecret)).toThrow(
      expect.objectContaining({ code: 'leyyo.core.settings.secret' }) as Error,
    );
  });
});
