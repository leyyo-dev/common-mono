// @leyyo/core first: it loads the Symbol.metadata polyfill that decorators need.
import '@leyyo/core';

export {
  Asl,
  asl,
  type AslKind,
  type ContextId,
  type RunOptions,
  type TestContextOptions,
} from './asl/asl.ts';
export {
  aslFieldsWhere,
  defineAslRules,
  type AslField,
  type AslFieldRule,
  type AslRuleSet,
  type AslRuleSetBase,
  type AslSchema,
} from './asl/rules.ts';
import './config/install.ts';
export {
  envSource,
  fileSource,
  type EnvSourceOptions,
  type FileSourceOptions,
} from './config/sources.ts';
export { readSystemInfo, systemInfo, type SystemInfo } from './config/system.ts';
import './log/install.ts';
export {
  StdoutWriterProvider,
  StdoutWriterSetup,
  type StdoutOptions,
  type StdoutWriterSetupOptions,
} from './log/stdout.ts';
export { handleUncaught, uncaughtHandler, type UncaughtOptions } from './log/uncaught.ts';
