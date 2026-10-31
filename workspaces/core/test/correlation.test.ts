import { afterEach, describe, expect, it } from 'vitest';
import {
  asl,
  config,
  ConfigLoadError,
  correlation,
  DeveloperError,
  type ConfigSource,
} from '@leyyo/core';

const source = (values: Record<string, string>): ConfigSource => ({
  name: 'test',
  keys: () => Object.keys(values),
  get: (key) => values[key],
});

afterEach(() => {
  correlation.$testReset();
  config.$testReset();
});

describe('[27.1] correlation header', () => {
  it('[27.1.1] reads and writes Correlation-Id by default, in any case', () => {
    expect(correlation.header).toBe('Correlation-Id');
    expect(correlation.fromHeaders({ 'correlation-id': 'abc-1' })).toBe('abc-1');
    expect(correlation.fromHeaders({ 'CORRELATION-ID': ['x:2', 'y'] })).toBe('x:2');
    expect(correlation.fromHeaders({ other: 'z' })).toBeUndefined();
    const headers: Record<string, string> = {};
    asl.$test({ correlationId: 'run-7' }, () => {
      correlation.toHeaders(headers);
    });
    expect(headers).toEqual({ 'Correlation-Id': 'run-7' });
    const outside: Record<string, string> = {};
    correlation.toHeaders(outside);
    expect(outside).toEqual({});
  });

  it('[27.1.2] a malformed incoming id is refused', () => {
    expect(correlation.fromHeaders({ 'correlation-id': 'has space' })).toBeUndefined();
    expect(correlation.fromHeaders({ 'correlation-id': 'a'.repeat(129) })).toBeUndefined();
    expect(correlation.fromHeaders({ 'correlation-id': undefined })).toBeUndefined();
  });

  it('[27.1.3] the environment renames it or turns it off', () => {
    config.load({ sources: [source({ CORRELATION_HEADER: 'X-Request-Id' })] });
    expect(correlation.header).toBe('X-Request-Id');
    expect(correlation.fromHeaders({ 'x-request-id': 'r1', 'correlation-id': 'c1' })).toBe('r1');
    config.$testReset();
    config.load({ sources: [source({ CORRELATION: 'off' })] });
    expect(correlation.header).toBeUndefined();
    expect(correlation.fromHeaders({ 'correlation-id': 'c1' })).toBeUndefined();
    const headers: Record<string, string> = {};
    asl.$test({ correlationId: 'run-8' }, () => {
      expect(asl.correlationId).toBe('run-8');
      correlation.toHeaders(headers);
    });
    expect(headers).toEqual({});
    config.$testReset();
    expect(() => config.load({ sources: [source({ CORRELATION_HEADER: 'bad name' })] })).toThrow(
      ConfigLoadError,
    );
  });

  it('[27.1.4] code wins over the environment', () => {
    config.load({ sources: [source({ CORRELATION_HEADER: 'X-Request-Id' })] });
    correlation.configure({ header: 'Trace-Id' });
    expect(correlation.header).toBe('Trace-Id');
    correlation.configure({ isEnabled: false });
    expect(correlation.header).toBeUndefined();
    expect(() => {
      correlation.configure({ header: 'a b' });
    }).toThrow(DeveloperError);
  });
});
