import { ExpressProvider } from '@leyyo/http-express';
import { serverSuite } from '../../server/test/server-suite.ts';

serverSuite(1, (http) => ExpressProvider.create().http(http).attach());
