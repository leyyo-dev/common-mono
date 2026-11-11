import { afterEach, describe, expect, it } from 'vitest';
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
  it('[45.1.1] where is the line of the code that made it; a given where wins; never an Error', () => {
    const made = new DeveloperWarning('warning-test.wide', 'Wide', { size: 3 });
    expect(made.where).toMatch(/test[\\/]developer-warning\.test\.ts:\d+$/);
    expect(made.message).toBe('Wide');
    expect(made.key).toBe('warning-test.wide');
    expect(made).not.toBeInstanceOf(Error);
    expect(new DeveloperWarning('warning-test.wide').message).toBe('warning-test.wide');
    expect(new DeveloperWarning('warning-test.wide', { where: 'a.ts:3' }).where).toBe('a.ts:3');
  });

  it('[45.1.2] emit logs at warn once per key and place', () => {
    const lines = logger.$testCapture();
    const warning = new DeveloperWarning('warning-test.wide', 'Wide', { where: 'a.ts:3' });
    expect(developerWarnings.emit(warning)).toBe(true);
    expect(developerWarnings.emit(warning)).toBe(false);
    expect(
      developerWarnings.emit(
        new DeveloperWarning('warning-test.wide', 'Wide', { where: 'b.ts:1' }),
      ),
    ).toBe(true);
    expect(lines).toHaveLength(2);
    expect(lines[0]?.level).toBe('warn');
    expect(lines[0]?.logger).toBe('leyyo.core.DeveloperWarning');
    expect(lines[0]?.error).toMatchObject({
      name: 'DeveloperWarning',
      code: 'warning-test.wide',
      group: 'developer',
      where: 'a.ts:3',
    });
    expect(lines[0]?.error?.stack).toBeUndefined();
    expect(lines[0]?.error?.params?.['where']).toBeUndefined();
  });

  it('[45.1.3] the text log prints it as the block of a developer error', () => {
    const lines = logger.$testCapture();
    developerWarnings.warn('warning-test.block', 'Too wide', {
      hint: 'The rule in one sentence.',
      fix: 'Do this:\nfoo();',
    });
    const text = renderText(lines[0] ?? { level: 'info', time: new Date(), message: '' });
    expect(text).toContain('WARN ');
    expect(text).toContain('DeveloperWarning [warning-test.block, developer]: Too wide');
    expect(text).toMatch(/\n {4}where: (.*[\\/])?test[\\/]developer-warning\.test\.ts:\d+\n/);
    expect(text).toContain('\n    why:   The rule in one sentence.\n');
    expect(text).toContain('\n    fix:   Do this:\n           foo();');
  });
});

describe('[45.2] size recommendations at startup', () => {
  it('[45.2.1] a host with more than 10 endpoints is warned, at the line of its class', () => {
    const warning = sizeWarnings().get(WideController.name);
    expect(warning?.key).toBe('leyyo.core.size.endpoints');
    expect(warning?.message).toBe('WideController has 11 endpoints, more than 10');
    expect(warning?.where).toMatch(/test[\\/]developer-warning\.test\.ts:\d+$/);
    const line = Number(warning?.where?.split(':').pop());
    expect(line).toBeGreaterThan(20);
  });

  it('[45.2.2] 10 endpoints are fine; two routes on one method are one endpoint', () => {
    expect(sizeWarnings().has(FullController.name)).toBe(false);
  });

  it('[45.2.3] a service with more than 10 public methods is warned', () => {
    const warning = sizeWarnings().get(WideService.name);
    expect(warning?.key).toBe('leyyo.core.size.methods');
    expect(warning?.params['count']).toBe(11);
  });

  it('[45.2.4] private, $test methods and accessors are not counted', () => {
    expect(sizeWarnings().has(NarrowService.name)).toBe(false);
  });

  it('[45.2.5] claude-ignore sty.3 above the class excuses it; another scope does not', () => {
    const found = sizeWarnings();
    expect(found.has(ExcusedService.name)).toBe(false);
    expect(found.has(OtherScopeService.name)).toBe(true);
  });

  it('[45.2.6] a second run warns no more', () => {
    sizeWarnings();
    expect(sizeWarnings().size).toBe(0);
  });
});
