import type { ConfigHandover } from '../config/engine.ts';
import type { MetricLabels, MetricSpec } from '../infra/metric-factory.ts';
import type { LogRecord } from '../log/record.ts';
import type { CarriedContext, CarriedError, CarriedValue } from './codec.ts';

/**
 * The one call an isolated worker runs, handed over with the worker's data.
 * @internal
 */
export interface IsolatedCall {
  readonly method: string;
  readonly args: readonly CarriedValue[];
  readonly context: CarriedContext;
}

/**
 * What the main thread sends a running isolated worker: abort its call, take a change of the
 * config.
 * @internal
 */
export type ToWorkerMessage =
  | { readonly type: 'abort'; readonly reason: 'aborted' | 'timeout' }
  | { readonly type: 'config'; readonly layers: ConfigHandover['layers'] }
  | RelayAnswerMessage;

/**
 * The main thread's answer of a relayed call (`isolated.relay.call`): its result or its error.
 * @internal
 */
export type RelayAnswerMessage =
  | { readonly type: 'relay-result'; readonly id: number; readonly value: CarriedValue }
  | { readonly type: 'relay-failure'; readonly id: number; readonly error: CarriedError };

/**
 * A relayed call of a worker (`isolated.relay.call`), with the context of the call, or its abort.
 * @internal
 */
export type RelayCallMessage =
  | {
      readonly type: 'relay';
      readonly id: number;
      readonly name: string;
      readonly payload: CarriedValue;
      readonly context: CarriedContext;
    }
  | { readonly type: 'relay-abort'; readonly id: number };

/**
 * What an isolated worker sends the main thread: its log lines and measurements, the notices of
 * its call (`isolated.notify`), the answer of its call, that it stopped, and its relayed calls
 * (`isolated.relay`).
 * @internal
 */
export type FromWorkerMessage =
  | { readonly type: 'log'; readonly record: LogRecord }
  | {
      readonly type: 'metric';
      readonly kind: 'counter' | 'histogram' | 'gauge';
      readonly spec: MetricSpec;
      readonly op: 'inc' | 'dec' | 'observe';
      readonly labels: MetricLabels;
      readonly value: number | undefined;
    }
  | { readonly type: 'notice'; readonly value: CarriedValue }
  | { readonly type: 'result'; readonly value: CarriedValue }
  | { readonly type: 'failure'; readonly error: CarriedError }
  | { readonly type: 'done' }
  | RelayCallMessage;
