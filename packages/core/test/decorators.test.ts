import { describe, expect, it } from 'vitest';
import {
  Clamp,
  Component,
  getComponent,
  getComponentInfo,
  getTracedMembers,
  Trace,
  type TraceEntry,
} from '@leyyo/core';

describe('[4.1] @Component (class decorator)', () => {
  it('[4.1.1] registers the class by name and writes its info to Symbol.metadata', () => {
    @Component('core-test.user')
    class UserService {}

    expect(getComponent('core-test.user')).toBe(UserService);
    expect(getComponentInfo(UserService)).toEqual({ name: 'core-test.user' });
  });

  it('[4.1.2] rejects a second class with the same name', () => {
    @Component('core-test.duplicate')
    class First {}

    expect(First).toBeDefined();
    expect(() => {
      @Component('core-test.duplicate')
      class Second {}
      return Second;
    }).toThrow('Component "core-test.duplicate" is already registered');
  });
});

describe('[4.2] @Trace (method decorator)', () => {
  it('[4.2.1] records each call and keeps the method working', () => {
    const log: TraceEntry[] = [];

    class Calculator {
      @Trace(log)
      add(a: number, b: number): number {
        return a + b;
      }
    }

    expect(new Calculator().add(2, 3)).toBe(5);
    expect(log).toEqual([{ member: 'add', args: [2, 3] }]);
  });

  it('[4.2.2] inherits traced members through the metadata prototype chain', () => {
    const log: TraceEntry[] = [];

    class Base {
      @Trace(log)
      base(): string {
        return 'base';
      }
    }
    class Child extends Base {
      @Trace(log)
      child(): string {
        return 'child';
      }
    }

    expect(getTracedMembers(Base)).toEqual(['base']);
    expect(getTracedMembers(Child)).toEqual(['base', 'child']);
  });
});

describe('[4.3] @Clamp (accessor decorator)', () => {
  class Volume {
    @Clamp(0, 10)
    accessor level = 15;
  }

  it('[4.3.1] clamps the initial value', () => {
    expect(new Volume().level).toBe(10);
  });

  it('[4.3.2] clamps every later assignment', () => {
    const volume = new Volume();
    volume.level = -3;
    expect(volume.level).toBe(0);
    volume.level = 4;
    expect(volume.level).toBe(4);
  });

  it('[4.3.3] rejects an invalid range', () => {
    expect(() => Clamp(5, 1)).toThrow(RangeError);
  });
});

describe('[4.4] metadata readers', () => {
  it('[4.4.1] return empty results for a class without decorators', () => {
    class Plain {
      value = 1;
    }

    expect(getComponentInfo(Plain)).toBeUndefined();
    expect(getTracedMembers(Plain)).toEqual([]);
    expect(new Plain().value).toBe(1);
  });
});
