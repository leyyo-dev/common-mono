import V from "validator";
import {Fqn} from "@leyyo/fqn";
import {AssignCast} from "../cast/src";
import {FQN_NAME} from "../internal-component";
import {MongoIdAlias, MongoIdOpt} from "./mongo-id/index-types";
import {AbstractStringFormat} from "../abstract";

type _T = MongoIdAlias;
type _O = MongoIdOpt;
@Fqn(...FQN_NAME)
@AssignCast('MongoId')
class MongoIdFormat extends AbstractStringFormat<_T, _O> {
    protected readonly _name: string = 'mongoId';
    protected _is(text: string, opt?: _O): boolean {
        return V.isMongoId(text);
    }
}
export const mongoIdFormat = new MongoIdFormat();