import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  config,
  developerWarnings,
  healthChecks,
  testResets,
  transportPolicy,
  type HealthCheckSpec,
  type TransportConnection,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

afterEach(async () => {
  await testResets.$testRun();
  vi.restoreAllMocks();
});

/** Loads a config that states the environment, with more keys. */
function environmentOf(environment: string, env: Record<string, string> = {}): void {
  config.load({ sources: [testTool.source({ DEPLOY_ENV: environment, ...env })] });
}

/** The trusted network of a mesh. */
const MESH = {
  TRANSPORT_TRUSTED_HOSTS: '*.svc.cluster.local;*.svc;legacy.internal',
  TRANSPORT_TRUSTED_REASON: 'service mesh mTLS (Istio)',
};

const plain: TransportConnection = {
  kind: 'postgres',
  name: 'orders',
  address: 'db.internal:5432',
  tls: 'none',
  hasCredentials: true,
};

describe('transportPolicy', () => {
  test('[common-t1669] loopback is 127.0.0.0/8, ::1, localhost and a Unix socket, in any form', () => {
    for (const address of [
      '127.0.0.1',
      '127.8.9.10:5432',
      'localhost',
      'LOCALHOST.:25',
      '::1',
      '[::1]:5432',
      '0:0:0:0:0:0:0:1',
      '::ffff:127.0.0.1',
      'http://localhost:8080/x',
      'ws://[::1]:8182/gremlin',
      'postgres://u:p@127.0.0.1/db',
      '/var/run/postgresql',
    ]) {
      assert.equal(transportPolicy.isLoopback(address), true, address);
    }
    for (const address of [
      'db.internal',
      '10.0.0.1:5432',
      '::2',
      'http://localhost.evil.example',
      'http://127.0.0.1.nip.io',
      'https://idp.example/jwks',
      '[2001:db8::1]:443',
    ]) {
      assert.equal(transportPolicy.isLoopback(address), false, address);
    }
    assert.equal(transportPolicy.hostOf('https://u:p@[2001:db8::1]:8443/x?y'), '2001:db8::1');
    assert.equal(transportPolicy.hostOf('db.internal:5432'), 'db.internal');
  });

  test('[common-t1670] verified TLS goes anywhere and loopback goes as it is, in production too', () => {
    environmentOf('production');
    assert.equal(transportPolicy.check({ ...plain, tls: 'verified' }), 'secure');
    for (const tls of ['none', 'opportunistic', 'unverified'] as const) {
      assert.equal(transportPolicy.check({ ...plain, address: '127.0.0.1:5432', tls }), 'loopback');
    }
    testMatch.same(transportPolicy.exceptions(), []);
  });

  test('[common-t1671] off loopback anything but verified TLS is refused without an exception, in every environment', () => {
    for (const environment of ['development', 'test', 'staging', 'production']) {
      config.$testReset();
      environmentOf(environment);
      for (const tls of ['none', 'opportunistic', 'unverified'] as const) {
        assert.throws(
          () => transportPolicy.check({ ...plain, tls }),
          testMatch.error({
            code: 'leyyo.core.transport.refused',
            params: { kind: 'postgres', name: 'orders', tls },
          }),
        );
      }
    }
  });

  test('[common-t1672] an exception is accepted with a reason in production, listed in the health output and warned about once', async () => {
    environmentOf('production');
    const warn = vi.spyOn(developerWarnings, 'warn');
    const insecure = { reason: 'mTLS by the mesh' };
    assert.equal(transportPolicy.check({ ...plain, insecure }), 'exception');
    assert.equal(transportPolicy.check({ ...plain, insecure }), 'exception');
    testMatch.same(transportPolicy.exceptions(), [
      {
        kind: 'postgres',
        name: 'orders',
        address: 'db.internal:5432',
        tls: 'none',
        hasCredentials: true,
        reason: 'mTLS by the mesh',
        environment: 'production',
      },
    ]);
    assert.equal(warn.mock.calls[0]?.[0], 'leyyo.core.transport.exception');
    const checks: HealthCheckSpec[] = [];
    healthChecks.use({
      register: (c) => checks.push(c),
      check: () => Promise.resolve({ status: 'UP' }),
    });
    const check = checks.find((c) => c.name === 'transport-exceptions');
    assert.ok(check !== undefined);
    assert.equal(check.critical, false);
    testMatch.like(await check.check(new AbortController().signal), {
      status: 'UP',
      details: { exceptions: [{ kind: 'postgres', reason: 'mTLS by the mesh' }] },
    });
  });

  test('[common-t1673] an exception without a reason passes in development and test only', () => {
    for (const environment of ['development', 'test']) {
      config.$testReset();
      environmentOf(environment);
      assert.equal(transportPolicy.check({ ...plain, insecure: { reason: ' ' } }), 'exception');
    }
    assert.equal(transportPolicy.exceptions()[0]?.reason, undefined);
    for (const environment of ['staging', 'production']) {
      config.$testReset();
      environmentOf(environment);
      assert.throws(
        () => transportPolicy.check({ ...plain, insecure: { reason: '' } }),
        testMatch.error({ code: 'leyyo.core.transport.no-reason', params: { environment } }),
      );
    }
    // An unset reason (a config field left empty) is no exception at all.
    assert.throws(
      () => transportPolicy.check({ ...plain, insecure: { reason: undefined } }),
      testMatch.error({ code: 'leyyo.core.transport.refused' }),
    );
  });

  test('[common-t1674] a process that states no environment counts as production', () => {
    vi.stubEnv('DEPLOY_ENV', undefined);
    vi.stubEnv('NODE_ENV', undefined);
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    assert.throws(
      () => transportPolicy.check({ ...plain, insecure: { reason: '' } }),
      testMatch.error({
        code: 'leyyo.core.transport.no-reason',
        params: { environment: 'production' },
      }),
    );
  });

  test('[common-t1675] errors and the listing never show the credentials or the path of an address', () => {
    environmentOf('production');
    const address = 'http://user:s3cret@vendor.example:8080/api?key=k';
    assert.throws(
      () => transportPolicy.check({ kind: 'http', address, tls: 'none', hasCredentials: true }),
      (e: unknown) => {
        const text = JSON.stringify(e) + String(e);
        assert.equal(text.includes('s3cret'), false);
        assert.equal(text.includes('key=k'), false);
        return true;
      },
    );
    transportPolicy.check({
      kind: 'http',
      address,
      tls: 'none',
      hasCredentials: true,
      insecure: { reason: 'closed network' },
    });
    assert.equal(transportPolicy.exceptions()[0]?.address, 'http://vendor.example:8080');
  });

  test('[common-t1676] a report it cannot read is a developer error', () => {
    for (const report of [
      { ...plain, tls: 'tls' as never },
      { ...plain, kind: 'Postgres' },
      { ...plain, address: ' ' },
    ]) {
      assert.throws(
        () => transportPolicy.check(report),
        testMatch.error({ code: 'leyyo.core.transport.invalid' }),
      );
    }
  });
});

describe('transportPolicy: the trusted network', () => {
  test('[common-t1677] a host matching TRANSPORT_TRUSTED_HOSTS is an exception with its reason, in production', () => {
    environmentOf('production', MESH);
    for (const address of [
      'http://orders.prod.svc.cluster.local:8040',
      'ws://graph.prod.svc:8182/gremlin',
      'LEGACY.internal:5432',
    ]) {
      assert.equal(transportPolicy.check({ ...plain, address }), 'exception', address);
    }
    testMatch.like(transportPolicy.exceptions()[0], {
      address: 'http://orders.prod.svc.cluster.local:8040',
      reason: 'service mesh mTLS (Istio)',
      trustedHost: '*.svc.cluster.local',
      environment: 'production',
    });
  });

  test('[common-t1678] a pattern matches whole labels only; anything else is refused', () => {
    environmentOf('production', MESH);
    for (const address of [
      'evilsvc.com',
      'svc',
      'orders.svc.cluster.local.evil.example',
      'xlegacy.internal',
      'a.legacy.internal',
    ]) {
      assert.throws(
        () => transportPolicy.check({ ...plain, address }),
        testMatch.error({ code: 'leyyo.core.transport.refused' }),
        address,
      );
    }
    assert.throws(
      () => {
        config.$testReset();
        environmentOf('production', { TRANSPORT_TRUSTED_HOSTS: 'svc*;*.svc' });
      },
      (e: unknown) => {
        assert.match(JSON.stringify(e), /leyyo\.core\.TransportConfig/);
        return true;
      },
    );
  });

  test('[common-t1679] without a reason the trusted network passes in development and test only', () => {
    const hosts = { TRANSPORT_TRUSTED_HOSTS: '*.svc' };
    for (const environment of ['development', 'test']) {
      config.$testReset();
      environmentOf(environment, hosts);
      assert.equal(transportPolicy.check({ ...plain, address: 'a.svc' }), 'exception');
    }
    for (const environment of ['staging', 'production']) {
      config.$testReset();
      environmentOf(environment, hosts);
      assert.throws(
        () => transportPolicy.check({ ...plain, address: 'a.svc' }),
        testMatch.error({
          code: 'leyyo.core.transport.no-reason',
          params: { environment, trustedHost: '*.svc' },
        }),
      );
    }
  });

  test('[common-t1680] the trusted network warns once per pattern and lists every connection', () => {
    environmentOf('production', MESH);
    const warn = vi.spyOn(developerWarnings, 'warn');
    transportPolicy.check({ ...plain, name: 'orders', address: 'orders.svc:5432' });
    transportPolicy.check({ ...plain, name: 'stock', address: 'stock.svc:5432' });
    transportPolicy.check({ ...plain, name: 'old', address: 'legacy.internal' });
    testMatch.same(
      warn.mock.calls.map((c) => [c[0], c[2]?.['trustedHost']]),
      [
        ['leyyo.core.transport.trusted', '*.svc'],
        ['leyyo.core.transport.trusted', 'legacy.internal'],
      ],
    );
    testMatch.same(
      transportPolicy.exceptions().map((e) => [e.name, e.trustedHost]),
      [
        ['orders', '*.svc'],
        ['stock', '*.svc'],
        ['old', 'legacy.internal'],
      ],
    );
  });

  test("[common-t1681] the connection's own exception wins over the trusted network; the default trusts nothing", () => {
    environmentOf('production', MESH);
    transportPolicy.check({ ...plain, address: 'a.svc', insecure: { reason: 'own reason' } });
    testMatch.like(transportPolicy.exceptions(), [{ reason: 'own reason' }]);
    assert.equal(transportPolicy.exceptions()[0]?.trustedHost, undefined);
    config.$testReset();
    environmentOf('production');
    assert.throws(
      () => transportPolicy.check({ ...plain, address: 'a.svc' }),
      testMatch.error({ code: 'leyyo.core.transport.refused' }),
    );
  });

  test('[common-t2093] a blank reason of the connection never hides the reason of the trusted network', () => {
    environmentOf('production', MESH);
    const warn = vi.spyOn(developerWarnings, 'warn');
    for (const [name, reason] of [
      ['empty', ''],
      ['blanks', '  '],
    ] as const) {
      const connection = { ...plain, name, address: 'a.svc', insecure: { reason } };
      assert.equal(transportPolicy.check(connection), 'exception');
    }
    testMatch.same(
      transportPolicy.exceptions().map((e) => [e.name, e.reason, e.trustedHost]),
      [
        ['empty', MESH.TRANSPORT_TRUSTED_REASON, '*.svc'],
        ['blanks', MESH.TRANSPORT_TRUSTED_REASON, '*.svc'],
      ],
    );
    // The trusted network let them through: its warning, once for the pattern.
    testMatch.same(
      warn.mock.calls.map((c) => c[0]),
      ['leyyo.core.transport.trusted'],
    );
  });

  test('[common-t2094] a blank reason of the connection counts as no option: the trusted network words the refusal, and off it the exception stays its own', () => {
    environmentOf('production', { TRANSPORT_TRUSTED_HOSTS: '*.svc' });
    const blank = { ...plain, insecure: { reason: ' ' } };
    assert.throws(
      () => transportPolicy.check({ ...blank, address: 'a.svc' }),
      (e: unknown) => {
        testMatch.error({
          code: 'leyyo.core.transport.no-reason',
          params: { trustedHost: '*.svc' },
        })(e);
        assert.match(JSON.stringify(e), /TRANSPORT_TRUSTED_REASON=/);
        return true;
      },
    );
    // Off the trusted network a blank reason is still the connection's own exception.
    assert.throws(
      () => transportPolicy.check(blank),
      (e: unknown) => {
        testMatch.error({ code: 'leyyo.core.transport.no-reason' })(e);
        assert.doesNotMatch(JSON.stringify(e), /trustedHost/);
        return true;
      },
    );
    config.$testReset();
    environmentOf('development', { TRANSPORT_TRUSTED_HOSTS: '*.svc' });
    assert.equal(transportPolicy.check({ ...blank, address: 'a.svc' }), 'exception');
    assert.equal(transportPolicy.check(blank), 'exception');
    testMatch.same(
      transportPolicy.exceptions().map((e) => [e.address, e.reason, e.trustedHost]),
      [
        ['a.svc', undefined, '*.svc'],
        ['db.internal:5432', undefined, undefined],
      ],
    );
  });
});
