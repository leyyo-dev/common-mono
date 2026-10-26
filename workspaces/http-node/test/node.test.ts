import { NodeHttpProvider } from '@leyyo/http-node';
import { serverSuite } from '../../http/test/server-suite.ts';

serverSuite(1, (http) => NodeHttpProvider.create().http(http).attach());
