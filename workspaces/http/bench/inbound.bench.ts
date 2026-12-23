import { describe, test } from 'vitest';
import { asl } from '@leyyo/core';
import { httpPrefer, viaHeader } from '@leyyo/common-http';

/** The headers of a request as a server keeps them: lower case, no `Via`, no `Prefer`. */
const HEADERS: Readonly<Record<string, string>> = {
  host: 'localhost:3000',
  connection: 'keep-alive',
  accept: 'application/json',
  'accept-encoding': 'gzip, deflate, br',
  'accept-language': 'en',
  'user-agent': 'bench',
};
const WITH_BOTH: Readonly<Record<string, string>> = {
  ...HEADERS,
  via: '1.1 gateway',
  prefer: 'return=minimal',
};

describe('what a server reads of the headers of every call', () => {
  test('fromInbound', async ({ bench }) => {
    await bench.compare(
      bench('asl.run of an empty call', () => {
        asl.run('http', () => undefined);
      }),
      bench('viaHeader and httpPrefer of a call without Via and Prefer', () => {
        asl.run('http', () => {
          viaHeader.fromInbound(HEADERS);
          httpPrefer.fromInbound(HEADERS);
        });
      }),
      bench('viaHeader and httpPrefer of a call with both', () => {
        asl.run('http', () => {
          viaHeader.fromInbound(WITH_BOTH);
          httpPrefer.fromInbound(WITH_BOTH);
        });
      }),
    );
  });
});
