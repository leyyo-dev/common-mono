import {decoratorPool} from "@leyyo/core";
import {FQN} from "../../internal";
import {MonoParamOpt} from "./index.types";

export function AsBody(): ParameterDecorator {
    return (clazz, propertyKey, index) =>
        id.process([clazz, propertyKey, index], {});
}

const id = decoratorPool.newId(AsBody)
    .fqn(FQN)
    .targets('parameter')
    .rules('no-multiple')
    .keywords('http-client')
    .processor((ins, p) => {
        ins.set(p);
    });
