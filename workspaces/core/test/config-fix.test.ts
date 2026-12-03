import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { BaseError, Config, config, Field, MultipleError } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

afterEach(() => {
  config.$testReset();
});

@Config('fix.test.Ports', { prefix: 'PT_PORTS' })
class PortsConfig {
  @Field('leyyo.core.Integer')
  withDefault = 3;
  @Field('leyyo.core.Integer')
  withoutDefault!: number;
}

describe('the fix of a value that does not fit', () => {
  test('[common-t1716] offers to leave a key unset only when its field has a default', () => {
    let fixes: Record<string, unknown> = {};
    try {
      config.load({
        sources: [
          testTool.source({ PT_PORTS_WITH_DEFAULT: 'x', PT_PORTS_WITHOUT_DEFAULT: 'y' }, 'env'),
        ],
      });
      config.get(PortsConfig);
    } catch (e) {
      const items = e instanceof MultipleError ? e.items : [BaseError.cast(e)];
      fixes = Object.fromEntries(
        items.map((i): [string, unknown] => [String(i.params['key']), i.params['fix']]),
      );
    }
    assert.equal(
      fixes['PT_PORTS_WITH_DEFAULT'],
      "Set PT_PORTS_WITH_DEFAULT to a value of leyyo.core.Integer, or leave it unset for the field's default.",
    );
    assert.equal(
      fixes['PT_PORTS_WITHOUT_DEFAULT'],
      'Set PT_PORTS_WITHOUT_DEFAULT to a value of leyyo.core.Integer.',
    );
  });
});
