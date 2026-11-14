import { afterEach, describe, expect, it } from 'vitest';
import { asl, config, ConfigLoadError, correlation, DeveloperError } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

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
    config.load({ sources: [testTool.source({ CORRELATION_HEADER: 'X-Request-Id' })] });
    expect(correlation.header).toBe('X-Request-Id');
    expect(correlation.fromHeaders({ 'x-request-id': 'r1', 'correlation-id': 'c1' })).toBe('r1');
    config.$testReset();
    config.load({ sources: [testTool.source({ CORRELATION: 'off' })] });
    expect(correlation.header).toBeUndefined();
    expect(correlation.fromHeaders({ 'correlation-id': 'c1' })).toBeUndefined();
    const headers: Record<string, string> = {};
    asl.$test({ correlationId: 'run-8' }, () => {
      expect(asl.correlationId).toBe('run-8');
      correlation.toHeaders(headers);
    });
    expect(headers).toEqual({});
    config.$testReset();
    expect(() =>
      config.load({ sources: [testTool.source({ CORRELATION_HEADER: 'bad name' })] }),
    ).toThrow(ConfigLoadError);
  });

  it('[27.1.4] code wins over the environment', () => {
    config.load({ sources: [testTool.source({ CORRELATION_HEADER: 'X-Request-Id' })] });
    correlation.configure({ header: 'Trace-Id' });
    expect(correlation.header).toBe('Trace-Id');
    correlation.configure({ isEnabled: false });
    expect(correlation.header).toBeUndefined();
    expect(() => {
      correlation.configure({ header: 'a b' });
    }).toThrow(DeveloperError);
  });

  it('[27.1.5] writing replaces a spelling of the header in another case', () => {
    const headers: Record<string, string> = { 'correlation-id': 'stale', Other: 'kept' };
    asl.$test({ correlationId: 'run-8' }, () => {
      correlation.toHeaders(headers);
    });
    expect(headers).toEqual({ 'Correlation-Id': 'run-8', Other: 'kept' });
  });
});

describe('[27.2] correlation of events', () => {
  it('[27.2.1] reads and writes correlation-id, whatever the HTTP header is', () => {
    correlation.configure({ header: 'X-Request-Id', isEnabled: false });
    expect(correlation.eventHeader).toBe('correlation-id');
    expect(correlation.fromEvent({ 'Correlation-Id': 'evt-1' })).toBe('evt-1');
    expect(correlation.fromEvent({ 'correlation-id': 'bad id!' })).toBeUndefined();
    const headers: Record<string, string> = {};
    asl.$test({ correlationId: 'evt-2' }, () => {
      correlation.toEvent(headers);
    });
    expect(headers).toEqual({ 'correlation-id': 'evt-2' });
  });
});
