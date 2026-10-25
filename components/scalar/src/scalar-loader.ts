import {Fqn} from '@leyyo/core';
import {Loader} from "@leyyo/injection";

import {FQN} from './internal';
import {decoratorItems} from "./decorators/loader";
import {literalItems} from "./literals/loader";
import {utilsItems} from "./utils/loader";


@Loader(...decoratorItems, ...literalItems, ...utilsItems)
@Fqn(FQN)
export class ScalarLoader {
}
