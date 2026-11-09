import { afterEach, describe, expect, it } from 'vitest';
import {
  asl,
  compileHandler,
  config,
  ConfigLoadError,
  Container,
  defineEndpoint,
  defineHost,
  DeveloperError,
  Field,
  inject,
  Injectable,
  logger,
  Output,
  renderText,
  testResets,
  type ConfigSource,
} from '@leyyo/core';
import { Config } from '@leyyo/core';

afterEach(async () => {
  await testResets.$testRun();
});

const hostDef = defineHost({ fqn: 'guide-test.Controller', context: 'http' });
const Controller = hostDef.factory(() => hostDef.decorate());
const routeDef = defineEndpoint<string>({ fqn: 'guide-test.Route', context: 'http' });
const Route = routeDef.factory((path: string) => routeDef.decorate(path));

class OrderDto {
  @Field('number') total!: number;
  @Field('text') code!: string;
}

@Controller()
class OrderController {
  @Route('/orders')
  @Output(OrderDto)
  get(): unknown {
    return { total: 'twelve', code: 'A-1' };
  }
}

@Injectable()
class Left {
  readonly right = inject(Right);
}

@Injectable()
class Right {
  readonly left = inject(Left);
}

@Config('guide-test.ShopConfig', { prefix: 'SHOP' })
class ShopConfig {
  @Field('integer') limit = 10;
}

/** The developer error `fn` throws. */
function thrown(fn: () => unknown): DeveloperError {
  try {
    fn();
  } catch (e) {
    if (e instanceof DeveloperError) {
      return e;
    }
  }
  throw new DeveloperError('guide-test.nothing-thrown');
}

describe('[40.1] developer errors that guide', () => {
  it('[40.1.1] where is the line of the code that made it; a given where wins', () => {
    const made = new DeveloperError('guide-test.wrong', 'Wrong', { option: 'x' });
    expect(made.where).toMatch(/test[\\/]developer-guide\.test\.ts:\d+$/);
    expect(made.params).not.toHaveProperty('where');
    const given = new DeveloperError('guide-test.wrong', 'Wrong', { where: 'a.ts:3 -> b.ts:9' });
    expect(given.where).toBe('a.ts:3 -> b.ts:9');
  });

  it('[40.1.2] the text log prints where, why and the lines of fix under the error', () => {
    const lines = logger.$testCapture();
    logger.named('guide-test').error(
      'setup failed',
      new DeveloperError('guide-test.wrong', 'Wrong', {
        hint: 'The rule in one sentence.',
        fix: 'Do this:\nfoo();',
      }),
    );
    const text = renderText(lines[0] ?? { level: 'info', time: new Date(), message: '' });
    expect(text).toMatch(/\n {4}where: (.*[\\/])?test[\\/]developer-guide\.test\.ts:\d+\n/);
    expect(text).toContain('\n    why:   The rule in one sentence.\n');
    expect(text).toContain('\n    fix:   Do this:\n           foo();');
    expect(lines[0]?.error?.params).toMatchObject({ hint: 'The rule in one sentence.' });
  });

  it('[40.1.3] a wrong @Output names the fields and their types, never the values', async () => {
    const plan = compileHandler(OrderController, 'get', {
      container: new Container({ classes: [OrderController] }),
    });
    const result = await asl.run('test', () => plan.invoke({}));
    expect(result.ok).toBe(false);
    const error = result.ok ? undefined : result.error;
    expect(error?.params['mismatches']).toEqual(['$.total: expected number, got string']);
    expect(String(error?.params['fix'])).toContain('$.total: expected number, got string');
    expect(String(error?.params['fix'])).not.toContain('twelve');
  });

  it('[40.1.4] a config load lists every key and its problem in fix, never a value', () => {
    const values: Record<string, unknown> = { SHOP_LIMIT: 'many' };
    const source: ConfigSource = {
      name: 'test',
      keys: () => Object.keys(values),
      get: (key) => values[key],
    };
    let error: unknown;
    try {
      config.load({ sources: [source] });
      config.get(ShopConfig);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ConfigLoadError);
    const fix = String((error as ConfigLoadError).params['fix']);
    expect(fix).toContain('SHOP_LIMIT');
    expect(fix).not.toContain('many');
  });

  it('[40.1.5] a dependency cycle tells which accessor breaks it', () => {
    const container = new Container({ classes: [Left, Right] });
    const error = thrown(() => container.get(Left));
    expect(error.code).toBe('leyyo.core.di.cycle');
    expect(String(error.params['fix'])).toContain('accessor');
    expect(error.params['hint']).toBeTypeOf('string');
  });
});
