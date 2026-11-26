import { afterEach, describe, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  createHmac,
  generateKeyPairSync,
  sign as signBytes,
  verify as verifyBytes,
} from 'node:crypto';
import { pathToFileURL } from 'node:url';
import {
  BundledAssetSource,
  config,
  DeveloperError,
  fileSource,
  handleUncaught,
  hubSigning,
  isolateProcessHost,
  nodeAssetSource,
  packageAssets,
  processHost,
  readSystemInfo,
  runtimeInfo,
  shutdownSignals,
  systemInfo,
  testResets,
  type AssetSource,
  type ProcessHost,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

/** The files of a bundle, as `leyyo-build assets` generates them. */
const BUNDLE = new BundledAssetSource({
  '@test/a/i18n/en.json': '{"x":1}',
  '@test/a/i18n/tr.json': '{"x":2}',
  'app/i18n/en.json': '{"x":3}',
  'app/i18n/notes.txt': 'skipped',
  'app/public/logo.bin': new Uint8Array([1, 2, 3]),
  'config/default.json': '{ "DB_HOST": "${DB}", "edge.section": { "timeout": 5 } }',
  'config/production.json': '{ "DB_PORT": 6000 }',
  'node_modules/@test/types/package.json': '{ "name": "@test/types", "version": "2.1.0" }',
});

/** A process host that records what it is asked. */
function fakeHost(): ProcessHost & {
  readonly exits: number[];
  readonly signals: Map<string, () => void>;
  fatal?: ((kind: 'exception' | 'rejection', error: unknown) => void) | undefined;
} {
  const host = {
    name: 'fake',
    hasSignals: true,
    exits: [] as number[],
    signals: new Map<string, () => void>(),
    fatal: undefined as ((kind: 'exception' | 'rejection', error: unknown) => void) | undefined,
    onSignal(signal: string, listener: () => void) {
      host.signals.set(signal, listener);
      return () => host.signals.delete(signal);
    },
    hasSignalListener: () => false,
    exit(code: number) {
      host.exits.push(code);
    },
    onFatal(listener: (kind: 'exception' | 'rejection', error: unknown) => void) {
      host.fatal = listener;
      return () => undefined;
    },
    uptimeSeconds: () => 7,
  };
  return host;
}

afterEach(async () => {
  packageAssets.$testReset();
  await testResets.$testRun();
  vi.unstubAllGlobals();
});

describe('AssetSource', () => {
  test('[common-t1430] a bundled source serves the packages and the application, in layers, with no file system', () => {
    packageAssets.add('@test/a', pathToFileURL('/nowhere/guard.js').href);
    packageAssets.useSource(BUNDLE);
    // The packages of core registered when they loaded; the test reads its own.
    const own = (origin: string): boolean => origin === '@test/a' || origin === 'app';
    testMatch.same(
      packageAssets.folders().filter((f) => own(f.origin)),
      [
        { origin: '@test/a', dir: '@test/a' },
        { origin: 'app', dir: 'app' },
      ],
    );
    testMatch.same(
      packageAssets
        .read('i18n')
        .filter((f) => own(f.origin))
        .map((f) => [f.origin, f.name, f.path, f.value]),
      [
        ['@test/a', 'en.json', '@test/a/i18n/en.json', { x: 1 }],
        ['@test/a', 'tr.json', '@test/a/i18n/tr.json', { x: 2 }],
        ['app', 'en.json', 'app/i18n/en.json', { x: 3 }],
      ],
    );
    assert.equal(packageAssets.read('settings').length, 0);
    const stop = packageAssets.watch('i18n', () => undefined);
    stop();
  });

  test('[common-t1431] a bundled source lists folders, reads bytes and finds installed packages; Node.js stays the default', () => {
    assert.equal(packageAssets.source, nodeAssetSource);
    testMatch.same([...(BUNDLE.list('app') ?? [])].sort(), ['i18n', 'public']);
    assert.equal(BUNDLE.list('app/missing'), undefined);
    testMatch.same(
      BUNDLE.readBytes(BUNDLE.join('app', 'public', 'logo.bin')),
      new Uint8Array([1, 2, 3]),
    );
    assert.equal(BUNDLE.readText('app/public/logo.bin'), '\u0001\u0002\u0003');
    testMatch.same(BUNDLE.installed('@test/types'), {
      location: 'node_modules/@test/types',
      version: '2.1.0',
    });
    assert.equal(BUNDLE.installed('@test/none'), undefined);
    const asSource: AssetSource = BUNDLE;
    assert.equal(
      asSource.watch(
        'app',
        () => undefined,
        () => undefined,
      ),
      undefined,
    );
    assert.equal(BUNDLE.resolve('./app/'), 'app');
  });

  test('[common-t1432] the config files are read through the asset source', () => {
    const source = fileSource({ source: BUNDLE, environment: 'production', env: { DB: 'db1' } });
    testMatch.same([...source.keys()].sort(), ['DB_HOST', 'DB_PORT', 'edge.section.timeout']);
    assert.equal(source.get('DB_HOST'), 'db1');
    assert.equal(source.get('DB_PORT'), 6000);
  });

  test('[common-t1433] useSource locates the packages registered before in the new source', () => {
    packageAssets.add('@test/a', pathToFileURL('/nowhere/guard.js').href);
    const dirOf = (): string | undefined =>
      packageAssets.folders().find((f) => f.origin === '@test/a')?.dir;
    assert.equal(dirOf(), '/nowhere/assets');
    packageAssets.useSource(BUNDLE);
    assert.equal(dirOf(), '@test/a');
    packageAssets.$testReset();
    assert.equal(packageAssets.source, nodeAssetSource);
  });
});

describe('config.load({ env })', () => {
  test('[common-t1434] builds the default sources from the variables given at the first request', () => {
    const given: unknown[] = [];
    config.useDefaultSources((env) => {
      given.push(env);
      return [testTool.source({ ...env }, 'env')];
    });
    config.load({ env: { DEPLOY_ENV: 'production', DB: 'db2' } });
    assert.equal(config.isLoaded, true);
    testMatch.same(given.at(-1), { DEPLOY_ENV: 'production', DB: 'db2' });
  });

  test('[common-t1435] variables with own sources are a developer error', () => {
    config.useSources(testTool.source({}, 'own'));
    assert.throws(
      () => config.load({ env: { DB: 'x' } }),
      testMatch.error({ code: 'leyyo.core.config.env-with-sources' }),
    );
    assert.throws(
      () => config.load({ env: {}, sources: [] }),
      testMatch.error({ code: 'leyyo.core.config.env-with-sources' }),
    );
  });
});

describe('RuntimeInfo', () => {
  test('[common-t1436] systemInfo is read on first use; given values win, serviceName follows the name', () => {
    runtimeInfo.use({ name: '@acme/orders', version: '1.4.0' });
    assert.equal(systemInfo.name, '@acme/orders');
    assert.equal(systemInfo.serviceName, 'orders');
    assert.equal(systemInfo.version, '1.4.0');
    assert.equal(systemInfo.instance, systemInfo.hostname);
    assert.equal(systemInfo.pid, process.pid);
    assert.equal(systemInfo.nodeVersion, process.versions.node);
    testMatch.like(JSON.parse(JSON.stringify(systemInfo)), { name: '@acme/orders' });
    runtimeInfo.$testReset();
    assert.notEqual(systemInfo.name, '@acme/orders');
  });

  test('[common-t1437] without a process the Node.js fields are undefined and the instance gets an id', () => {
    vi.stubGlobal('process', undefined);
    const info = readSystemInfo(undefined);
    vi.unstubAllGlobals();
    testMatch.like(info, {
      nodeVersion: undefined,
      pid: undefined,
      hostname: undefined,
      platform: 'unknown',
      arch: 'unknown',
    });
    assert.match(info.instance, /^isolate-[0-9a-f]{8}$/);
  });
});

describe('hub signing on WebCrypto', () => {
  const KEY = 'k'.repeat(40);

  test('[common-t1438] the signatures are those of node:crypto, both ways', async () => {
    const pair = generateKeyPairSync('ed25519');
    const privatePem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' });
    const signed = await hubSigning.sign(
      'edge.changed',
      { version: 1 },
      { current: privatePem },
      1000,
    );
    const text = JSON.stringify([
      'leyyo.hub.ed25519.v1',
      'edge.changed',
      1,
      1000,
      signed.$signature.keyId,
      '{"version":1}',
    ]);
    assert.equal(
      verifyBytes(
        null,
        Buffer.from(text),
        pair.publicKey,
        Buffer.from((signed.$signature as { sig: string }).sig, 'base64url'),
      ),
      true,
    );
    const nodeSig = signBytes(null, Buffer.from(text), pair.privateKey).toString('base64url');
    assert.equal(nodeSig, (signed.$signature as { sig: string }).sig);
    const mac = await hubSigning.sign('edge.changed', { version: 1 }, { current: KEY }, 1000);
    const macText = JSON.stringify([
      'leyyo.hub.v1',
      'edge.changed',
      1,
      1000,
      mac.$signature.keyId,
      '{"version":1}',
    ]);
    assert.equal(
      (mac.$signature as { mac: string }).mac,
      createHmac('sha256', KEY).update(macText).digest('base64url'),
    );
  });

  test('[common-t1439] a damaged signature fails its check; a PEM of another kind is refused by its form at once', async () => {
    const signed = await hubSigning.sign('edge.changed', { version: 1 }, { current: KEY });
    const damaged = { ...signed, $signature: { ...signed.$signature, mac: '!!*' } };
    testMatch.like(await hubSigning.open('edge.changed', damaged, { current: KEY }), {
      ok: false,
      reason: 'bad-signature',
    });
    const rsa = generateKeyPairSync('rsa', { modulusLength: 1024 }).publicKey.export({
      type: 'spki',
      format: 'pem',
    });
    assert.throws(
      () => hubSigning.keysOf({ current: rsa }),
      (e: unknown) =>
        e instanceof DeveloperError && (e.params as Record<string, unknown>)['type'] === 'rsa',
    );
    await assert.rejects(
      hubSigning.keyIdOf('-----BEGIN PUBLIC KEY-----\n@@@\n-----END PUBLIC KEY-----'),
      testMatch.error({ code: 'leyyo.core.hub.signing-key-invalid' }),
    );
  });

  test('[common-t1440] sendReport sends at once without HUB_REPORT_KEY and signed with it', async () => {
    const transport = testTool.transport();
    config.load({ sources: [testTool.source({}, 'env')] });
    const sent = hubSigning.sendReport(transport, 'edge.report', { a: 1 });
    // Sent before anything is awaited.
    testMatch.same(
      transport.sent.map((s) => s.data),
      [{ a: 1 }],
    );
    await sent;
    config.load({ sources: [testTool.source({ HUB_REPORT_KEY: KEY }, 'env')] });
    await hubSigning.sendReport(transport, 'edge.report', { a: 2 });
    testMatch.like(transport.sent[1]?.data, {
      a: 2,
      $signature: { keyId: await hubSigning.keyIdOf(KEY) },
    });
  });
});

describe('ProcessHost', () => {
  test('[common-t1441] the isolate host has no signals, no exit, and an age', () => {
    processHost.use(isolateProcessHost);
    assert.equal(processHost.name, 'isolate');
    assert.equal(processHost.hasSignals, false);
    assert.equal(processHost.hasSignalListener('SIGTERM'), false);
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    processHost.exit(1);
    assert.equal(exit.mock.calls.length, 0);
    processHost.onSignal('SIGTERM', () => undefined)();
    processHost.onFatal(() => undefined)();
    assert.ok(processHost.uptimeSeconds() > 0);
    processHost.$testReset();
    assert.equal(processHost.current.name, 'node');
  });

  test('[common-t1442] the shutdown signals listen and exit through the host', async () => {
    const host = fakeHost();
    processHost.use(host);
    const lifecycle = { stop: vi.fn(() => Promise.resolve([])) };
    shutdownSignals.take(lifecycle);
    testMatch.same([...host.signals.keys()], ['SIGTERM', 'SIGINT']);
    host.signals.get('SIGTERM')?.();
    await testTool.until(() => host.exits.length > 0);
    testMatch.same(host.exits, [0]);
    assert.equal(lifecycle.stop.mock.calls.length, 1);
  });

  test('[common-t1443] handleUncaught takes the fatal errors of the host and exits through it', async () => {
    const host = fakeHost();
    processHost.use(host);
    handleUncaught({ flushTimeoutMs: 10 });
    assert.notEqual(host.fatal, undefined);
    host.fatal?.('rejection', new Error('lost'));
    await testTool.until(() => host.exits.length > 0);
    testMatch.same(host.exits, [1]);
  });
});
