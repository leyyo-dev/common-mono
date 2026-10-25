import {Fqn} from "@leyyo/core";
import {Loader} from "@leyyo/injection";
import {FQN} from "./internal";
import {clientPool} from "./pool";

@Loader(clientPool)
@Fqn(FQN)
export class HttpClientLoader {

}
