import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import {
  defineEndpoint,
  defineHost,
  DeveloperWarning,
  developerWarnings,
  Injectable,
  logger,
  renderText,
  testResets,
} from '@leyyo/core';
import { sizeCheck } from '../src/lifecycle/size-check.ts';

afterEach(async () => {
  await testResets.$testRun();
});

const hostDef = defineHost({ fqn: 'warning-test.Controller', context: 'http' });
const Controller = hostDef.factory(() => hostDef.decorate());
const routeDef = defineEndpoint<string>({
  fqn: 'warning-test.Route',
  context: 'http',
  repeat: 'multiple',
});
const Route = routeDef.factory((path: string) => routeDef.decorate(path));

@Controller()
class WideController {
  @Route('/1') a1(): number {
    return 0;
  }
  @Route('/2') a2(): number {
    return 0;
  }
  @Route('/3') a3(): number {
    return 0;
  }
  @Route('/4') a4(): number {
    return 0;
  }
  @Route('/5') a5(): number {
    return 0;
  }
  @Route('/6') a6(): number {
    return 0;
  }
  @Route('/7') a7(): number {
    return 0;
  }
  @Route('/8') a8(): number {
    return 0;
  }
  @Route('/9') a9(): number {
    return 0;
  }
  @Route('/10') a10(): number {
    return 0;
  }
  @Route('/11') a11(): number {
    return 0;
  }
  helper(): number {
    return 0;
  }
}

@Controller()
class FullController {
  @Route('/1') a1(): number {
    return 0;
  }
  @Route('/2') a2(): number {
    return 0;
  }
  @Route('/3') a3(): number {
    return 0;
  }
  @Route('/4') a4(): number {
    return 0;
  }
  @Route('/5') a5(): number {
    return 0;
  }
  @Route('/6') a6(): number {
    return 0;
  }
  @Route('/7') a7(): number {
    return 0;
  }
  @Route('/8') a8(): number {
    return 0;
  }
  @Route('/9') a9(): number {
    return 0;
  }
  @Route('/10') @Route('/10b') a10(): number {
    return 0;
  }
}

@Injectable()
class WideService {
  m1(): number {
    return 0;
  }
  m2(): number {
    return 0;
  }
  m3(): number {
    return 0;
  }
  m4(): number {
    return 0;
  }
  m5(): number {
    return 0;
  }
  m6(): number {
    return 0;
  }
  m7(): number {
    return 0;
  }
  m8(): number {
    return 0;
  }
  m9(): number {
    return 0;
  }
  m10(): number {
    return 0;
  }
  m11(): number {
    return 0;
  }
}

@Injectable()
class NarrowService {
  m1(): number {
    return 0;
  }
  m2(): number {
    return 0;
  }
  m3(): number {
    return 0;
  }
  m4(): number {
    return 0;
  }
  m5(): number {
    return 0;
  }
  m6(): number {
    return 0;
  }
  m7(): number {
    return 0;
  }
  m8(): number {
    return 0;
  }
  m9(): number {
    return 0;
  }
  m10(): number {
    return 0;
  }
  get size(): number {
    return this.m1();
  }
  $testReset(): number {
    return 0;
  }
  _a(): number {
    return 0;
  }
  _b(): number {
    return 0;
  }
}

// claude-ignore sty.3 -- a facade that keeps the old API of the tests
@Injectable()
class ExcusedService {
  m1(): number {
    return 0;
  }
  m2(): number {
    return 0;
  }
  m3(): number {
    return 0;
  }
  m4(): number {
    return 0;
  }
  m5(): number {
    return 0;
  }
  m6(): number {
    return 0;
  }
  m7(): number {
    return 0;
  }
  m8(): number {
    return 0;
  }
  m9(): number {
    return 0;
  }
  m10(): number {
    return 0;
  }
  m11(): number {
    return 0;
  }
}

// claude-ignore naming -- another rule; the size rule still applies
@Injectable()
class OtherScopeService {
  m1(): number {
    return 0;
  }
  m2(): number {
    return 0;
  }
  m3(): number {
    return 0;
  }
  m4(): number {
    return 0;
  }
  m5(): number {
    return 0;
  }
  m6(): number {
    return 0;
  }
  m7(): number {
    return 0;
  }
  m8(): number {
    return 0;
  }
  m9(): number {
    return 0;
  }
  m10(): number {
    return 0;
  }
  m11(): number {
    return 0;
  }
}

/** The warnings of the size check, by the class they name. */
function sizeWarnings(): Map<string, DeveloperWarning> {
  const lines = logger.$testCapture();
  sizeCheck.run();
  const found = new Map<string, DeveloperWarning>();
  for (const line of lines) {
    const params = line.error?.params ?? {};
    if (line.error?.name === 'DeveloperWarning' && typeof params['class'] === 'string') {
      found.set(
        params['class'],
        new DeveloperWarning(line.error.code ?? '', line.error.message, {
          ...params,
          where: line.error.where,
        }),
      );
    }
  }
  return found;
}

describe('[45.1] developer warnings', () => {
  test('[45.1.1] where is the line of the code that made it; a given where wins; never an Error', () => {
    const made = new DeveloperWarning('warning-test.wide', 'Wide', { size: 3 });
    assert.match(made.where ?? '', /test[\\/]developer-warning\.test\.ts:\d+$/);
    assert.equal(made.message, 'Wide');
    assert.equal(made.key, 'warning-test.wide');
    assert.ok(!(made instanceof Error));
    assert.equal(new DeveloperWarning('warning-test.wide').message, 'warning-test.wide');
    assert.equal(new DeveloperWarning('warning-test.wide', { where: 'a.ts:3' }).where, 'a.ts:3');
  });

  test('[45.1.2] emit logs at warn once per key and place', () => {
    const lines = logger.$testCapture();
    const warning = new DeveloperWarning('warning-test.wide', 'Wide', { where: 'a.ts:3' });
    assert.equal(developerWarnings.emit(warning), true);
    assert.equal(developerWarnings.emit(warning), false);
    assert.equal(
      developerWarnings.emit(
        new DeveloperWarning('warning-test.wide', 'Wide', { where: 'b.ts:1' }),
      ),
      true,
    );
    assert.equal(lines.length, 2);
    assert.equal(lines[0]?.level, 'warn');
    assert.equal(lines[0].logger, 'leyyo.core.DeveloperWarning');
    testMatch.like(lines[0].error, {
      name: 'DeveloperWarning',
      code: 'warning-test.wide',
      group: 'developer',
      where: 'a.ts:3',
    });
    assert.equal(lines[0].error?.stack, undefined);
    assert.equal(lines[0].error?.params?.['where'], undefined);
  });

  test('[45.1.3] the text log prints it as the block of a developer error', () => {
    const lines = logger.$testCapture();
    developerWarnings.warn('warning-test.block', 'Too wide', {
      hint: 'The rule in one sentence.',
      fix: 'Do this:\nfoo();',
    });
    const text = renderText(lines[0] ?? { level: 'info', time: new Date(), message: '' });
    assert.ok(text.includes('WARN '));
    assert.ok(text.includes('DeveloperWarning [warning-test.block, developer]: Too wide'));
    assert.match(text, /\n {4}where: (.*[\\/])?test[\\/]developer-warning\.test\.ts:\d+\n/);
    assert.ok(text.includes('\n    why:   The rule in one sentence.\n'));
    assert.ok(text.includes('\n    fix:   Do this:\n           foo();'));
  });
});

describe('[45.2] size recommendations at startup', () => {
  test('[45.2.1] a host with more than 10 endpoints is warned, at the line of its class', () => {
    const warning = sizeWarnings().get(WideController.name);
    assert.equal(warning?.key, 'leyyo.core.size.endpoints');
    assert.equal(warning.message, 'WideController has 11 endpoints, more than 10');
    assert.match(warning.where ?? '', /test[\\/]developer-warning\.test\.ts:\d+$/);
    const line = Number(warning.where?.split(':').pop());
    assert.ok(line > 20);
  });

  test('[45.2.2] 10 endpoints are fine; two routes on one method are one endpoint', () => {
    assert.equal(sizeWarnings().has(FullController.name), false);
  });

  test('[45.2.3] a service with more than 10 public methods is warned', () => {
    const warning = sizeWarnings().get(WideService.name);
    assert.equal(warning?.key, 'leyyo.core.size.methods');
    assert.equal(warning.params['count'], 11);
  });

  test('[45.2.4] private, $test methods and accessors are not counted', () => {
    assert.equal(sizeWarnings().has(NarrowService.name), false);
  });

  test('[45.2.5] claude-ignore sty.3 above the class excuses it; another scope does not', () => {
    const found = sizeWarnings();
    assert.equal(found.has(ExcusedService.name), false);
    assert.equal(found.has(OtherScopeService.name), true);
  });

  test('[45.2.6] a second run warns no more', () => {
    sizeWarnings();
    assert.equal(sizeWarnings().size, 0);
  });
});
