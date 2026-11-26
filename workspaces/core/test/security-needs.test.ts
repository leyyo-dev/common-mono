import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  compileHandler,
  Container,
  defineEndpoint,
  defineHost,
  Lifecycle,
  logger,
  RawInput,
  RawOutput,
  Registry,
} from '@leyyo/core';

// A file of its own: no handler of another test is noted before this one.
describe('the warning about a missing security layer', () => {
  test('[common-t1374] a handler no caller reaches (a job, an event) needs no security layer: no leyyo.core.security.none', async () => {
    const jobHost = defineHost({ fqn: 'security-needs-test.Jobs', context: 'event' });
    const Jobs = jobHost.factory(() => jobHost.decorate());
    const runDef = defineEndpoint({ fqn: 'security-needs-test.Run', context: 'event' });
    const Run = runDef.factory(() => runDef.decorate());
    @Jobs()
    class ReceiptJob {
      @Run() @RawInput() @RawOutput() run(): string {
        return 'sent';
      }
    }
    compileHandler(ReceiptJob, 'run', { container: new Container({ classes: [ReceiptJob] }) });
    const lines = logger.$testCapture();
    const lifecycle = new Lifecycle({ container: new Container(), registry: new Registry() });
    await lifecycle.start();
    await lifecycle.stop();
    assert.equal(lines.filter((l) => l.error?.code === 'leyyo.core.security.none').length, 0);
  });
});
