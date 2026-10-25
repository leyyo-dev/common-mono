import {decoratorPool} from "@leyyo/core";
import {FQN} from "../../internal";
import {MonoParamOpt} from "./index.types";
import {$assert, $dev} from "@leyyo/common";

export function AsCookie(field?: string): ParameterDecorator {
    return (clazz, propertyKey, index) =>
        id.process([clazz, propertyKey, index], {field});
}

const id = decoratorPool.newId<MonoParamOpt>(AsCookie)
    .fqn(FQN)
    .targets('parameter')
    .rules('no-multiple')
    .keywords('http-client')
    .processor((ins, p) => {
        $assert.textOptional(p.field, $dev.desc(ins, {field: 'field'}));
        ins.set(p);
    });
