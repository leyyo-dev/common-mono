import {Dict} from "@leyyo/common";
import {Fqn} from "@leyyo/core";
import {FormatUtilsLike} from "./index-types";
import {FQN_NAME} from "../internal-component";

@Fqn(FQN_NAME)
class FormatUtils implements FormatUtilsLike {
    options<O extends Dict>(opt: O, map: Record<keyof O, string>): Dict {
        return {};
    }
}
export const formatUtils: FormatUtilsLike = new FormatUtils();