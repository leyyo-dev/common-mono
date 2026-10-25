import {$callback, LeyyoError} from "@leyyo/common";
import {FQN} from "./internal";

export class WrapperError extends LeyyoError {

}
$callback.queue('ly:error:register', [WrapperError, FQN]);
