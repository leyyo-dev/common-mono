import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  compileHandler,
  Container,
  defineEndpoint,
  defineHost,
  defineInterceptor,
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
      @Run()
      @RawInput()
      @RawOutput()
      run(): string {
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

  // In this order: once a closed handler is noted, the warning comes for every later start.
  const httpHost = defineHost({ fqn: 'security-needs-test.Hooks', context: 'http' });
  const Hooks = httpHost.factory(() => httpHost.decorate());
  const receiveDef = defineEndpoint({ fqn: 'security-needs-test.Receive', context: 'http' });
  const Receive = receiveDef.factory(() => receiveDef.decorate());
  const startAndCount = async (): Promise<number> => {
    const lines = logger.$testCapture();
    const lifecycle = new Lifecycle({ container: new Container(), registry: new Registry() });
    await lifecycle.start();
    await lifecycle.stop();
    return lines.filter((l) => l.error?.code === 'leyyo.core.security.none').length;
  };

  test('[common-t1379] a handler whose middleware secures itself (a webhook signature) needs no security layer', async () => {
    const verifyDef = defineInterceptor({
      fqn: 'security-needs-test.Verify',
      contexts: ['http'],
      tags: ['security', 'secures-itself'],
    });
    verifyDef.setCallback((_ctx, _options, call) => call());
    const Verify = verifyDef.factory(() => verifyDef.decorate());
    @Hooks()
    class PaymentHooks {
      @Receive()
      @Verify()
      @RawInput()
      @RawOutput()
      paid(): string {
        return 'ok';
      }
    }
    compileHandler(PaymentHooks, 'paid', { container: new Container({ classes: [PaymentHooks] }) });
    assert.equal(await startAndCount(), 0);
  });

  test('[common-t1380] a security middleware that needs the layer (only the security tag) still brings the warning', async () => {
    const authDef = defineInterceptor({
      fqn: 'security-needs-test.Auth',
      contexts: ['http'],
      tags: ['security'],
    });
    authDef.setCallback((_ctx, _options, call) => call());
    const Auth = authDef.factory(() => authDef.decorate());
    @Hooks()
    class OrderHooks {
      @Receive()
      @Auth()
      @RawInput()
      @RawOutput()
      list(): string {
        return 'ok';
      }
    }
    compileHandler(OrderHooks, 'list', { container: new Container({ classes: [OrderHooks] }) });
    assert.equal(await startAndCount(), 1);
  });
});
