import { FastifyProvider } from '@leyyo/http-fastify';
import { serverSuite } from '../../server/test/server-suite.ts';

serverSuite(1, (http) => FastifyProvider.create().http(http).attach());
