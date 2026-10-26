import { ExpressProvider } from '@leyyo/http-express';
import { serverSuite } from '../../http/test/server-suite.ts';

serverSuite(1, (http) => ExpressProvider.create().http(http).attach());
