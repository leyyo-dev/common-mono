import { asl } from '../asl/asl.ts';
import { fieldGuard, permissionCheck, securityNeeds } from '../auth/auth.ts';
import { correlation } from '../asl/correlation.ts';
import { headerAliases } from '../asl/header-aliases.ts';
import { callLanguage, errorTexts } from '../asl/language.ts';
import { languagePolicy } from '../asl/language-policy.ts';
import { tracing } from '../asl/tracing.ts';
import { config } from '../config/engine.ts';
import { settings } from '../config/settings.ts';
import { runtimeInfo } from '../config/system.ts';
import { container } from '../di/container.ts';
import { injectRecords } from '../di/inject-records.ts';
import { pipeline } from '../handler/pipeline.ts';
import { lifecycle } from '../lifecycle/lifecycle.ts';
import { $testResetSetup } from '../lifecycle/setup.ts';
import { processHost } from '../lifecycle/process-host.ts';
import { backgroundWork } from '../lifecycle/background-work.ts';
import { deprecationMarks } from './deprecation-marks.ts';
import { scheduledRounds } from '../lifecycle/scheduled-rounds.ts';
import { shutdownSignals } from '../lifecycle/shutdown-signals.ts';
import { tasks } from '../lifecycle/tasks.ts';
import { developerTodos } from '../log/developer-todos.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import { logger } from '../log/logger.ts';
import { drainNeeds } from '../infra/drain-needs.ts';
import { healthChecks } from '../infra/health-checks.ts';
import { transportPolicy } from '../infra/transport-policy.ts';
import { metricFactory } from '../infra/metric-factory.ts';
import { knownPii } from '../pipeline/known-pii.ts';
import { typeRecords } from '../pipeline/type-records.ts';
import { connections } from '../provider/connections.ts';
import { provider } from '../provider/pool.ts';
import { registry } from './registry.ts';
import { testResets } from './test-resets.ts';

// The resets of the singletons of @leyyo/core. They run in the reverse order: the lifecycle first,
// "setup done" last. The registry of decorators is only unlocked and the package guard is not
// reset: they hold what the modules defined when they loaded, which a test cannot load again.
// Only the states every start needs are here; a group an application may not use (the catalog,
// the source hooks, the hub, isolated workers) registers its reset itself when its module loads,
// so this list never holds such a group in the start's module graph.
testResets.register('leyyo.core.setup', $testResetSetup);
testResets.register('leyyo.core.inject-records', () => {
  injectRecords.$testReset();
});
testResets.register('leyyo.core.type-records', () => {
  typeRecords.$testReset();
});
testResets.register('leyyo.core.asl', () => {
  asl.$testReset();
});
testResets.register('leyyo.core.correlation', () => {
  correlation.$testReset();
});
testResets.register('leyyo.core.header-aliases', () => {
  headerAliases.$testReset();
});
testResets.register('leyyo.core.tracing', () => {
  tracing.$testReset();
});
testResets.register('leyyo.core.call-language', () => {
  callLanguage.$testReset();
});
testResets.register('leyyo.core.language-policy', () => {
  languagePolicy.$testReset();
});
testResets.register('leyyo.core.error-texts', () => {
  errorTexts.$testReset();
});
testResets.register('leyyo.core.known-pii', () => {
  knownPii.$testReset();
});
testResets.register('leyyo.core.provider', () => {
  provider.$testReset();
});
testResets.register('leyyo.core.tasks', () => {
  tasks.$testReset();
});
testResets.register('leyyo.core.connections', () => {
  connections.$testReset();
});
testResets.register('leyyo.core.health-checks', () => {
  healthChecks.$testReset();
});
testResets.register('leyyo.core.transport-policy', () => {
  transportPolicy.$testReset();
});
testResets.register('leyyo.core.metric-factory', () => {
  metricFactory.$testReset();
});
testResets.register('leyyo.core.drain-needs', () => {
  drainNeeds.$testReset();
});
testResets.register('leyyo.core.developer-warnings', () => {
  developerWarnings.$testReset();
});
testResets.register('leyyo.core.developer-todos', () => {
  developerTodos.$testReset();
});
testResets.register('leyyo.core.logger', () => {
  logger.$testReset();
});
testResets.register('leyyo.core.settings', () => {
  settings.$testReset();
});
testResets.register('leyyo.core.config', () => {
  config.$testReset();
});
testResets.register('leyyo.core.pipeline', () => {
  pipeline.$testReset();
});
testResets.register('leyyo.core.permission-check', () => {
  permissionCheck.$testReset();
});
testResets.register('leyyo.core.field-guard', () => {
  fieldGuard.$testReset();
});
testResets.register('leyyo.core.security-needs', () => {
  securityNeeds.$testReset();
});
testResets.register('leyyo.core.registry', () => {
  registry.$testUnlock();
});
testResets.register('leyyo.core.container', () => {
  container.$testReset();
});
testResets.register('leyyo.core.runtime-info', () => {
  runtimeInfo.$testReset();
});
testResets.register('leyyo.core.process-host', () => {
  processHost.$testReset();
});
testResets.register('leyyo.core.background-work', () => {
  backgroundWork.$testReset();
});
testResets.register('leyyo.core.scheduled-rounds', () => {
  scheduledRounds.$testReset();
});
testResets.register('leyyo.core.deprecation-marks', () => {
  deprecationMarks.$testReset();
});
testResets.register('leyyo.core.shutdown-signals', () => {
  shutdownSignals.$testReset();
});
testResets.register('leyyo.core.lifecycle', () => {
  lifecycle.$testReset();
});
