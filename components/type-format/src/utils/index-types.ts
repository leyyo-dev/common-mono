import {Dict} from "@leyyo/common";

export interface FormatUtilsLike {
    options<O extends Dict>(opt: O, map: Record<keyof O, string>): Dict;
}