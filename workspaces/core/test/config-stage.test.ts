import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { Config, config, DeveloperError, Field } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

@Config('config.stage.First', { prefix: 'STAGED' })
class FirstConfig {
  @Field('leyyo.core.PlainText')
  name = 'first';
}

// The same prefix as FirstConfig: the two only load while one of them is staged.
@Config('config.stage.Second', { prefix: 'STAGED' })
class SecondConfig {
  @Field('leyyo.core.PlainText')
  name = 'second';
}
// Staged unless a test puts it back, so no other load meets the clash.
config.$testStage(SecondConfig);

describe('config staging', () => {
  afterEach(() => {
    config.$testUnstage(FirstConfig);
    config.$testUnstage(SecondConfig);
    config.$testStage(SecondConfig);
    config.$testReset();
  });

  test('[common-t1890] a staged section leaves the load and every read, frees its prefix and comes back built again', () => {
    config.$testUnstage(SecondConfig);
    const clash = testTool.errorOf(() => config.load({ sources: [] }));
    assert.ok(clash instanceof DeveloperError);
    assert.equal(clash.code, 'leyyo.core.config.duplicate-prefix');

    config.$testStage(FirstConfig);
    config.load({ sources: [] });
    assert.equal(config.get(SecondConfig).name, 'second');
    const staged = testTool.errorOf(() => config.get(FirstConfig));
    assert.ok(staged instanceof DeveloperError);
    assert.equal(staged.code, 'leyyo.core.config.staged');
    assert.throws(() => config.classOf('config.stage.First'), DeveloperError);

    config.$testStage(SecondConfig);
    config.$testUnstage(FirstConfig);
    config.load({ sources: [] });
    assert.equal(config.get(FirstConfig).name, 'first');
    assert.throws(() => config.get(SecondConfig), DeveloperError);
  });
});
