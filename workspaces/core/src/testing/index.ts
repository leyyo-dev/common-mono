// The core comes first, as in its main entry: the polyfill, then the guard, so the bundle (one copy
// of the modules every entry shares) runs them before any definition reaches the registries.
import '../polyfill.ts';
import '../leyyo/guard.ts';

// Test helpers of @leyyo/core without a test runner (no Vitest import), for the tests of every
// leyyo package: config sources, thrown errors, waiting, a recording hook transport, a lifecycle
// of its own and the keys of a server suite; and the comparisons node:assert lacks (`testMatch`).
export {
  testTool,
  type RecordingTransport,
  type SentEvent,
  type TestConfigSource,
  type TestTool,
  type UntilOptions,
} from './test-tool.ts';
export type { MetricCall, RecordedMetric, RecordingInfra } from './recording-infra.ts';
export { testMatch, type TestMatch, type TestMatcher } from './test-match.ts';
