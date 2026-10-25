import {decoratorPool} from "@leyyo/core";
import {FQN} from "../../internal";
import {AsBody} from "./as-body";

export function AsPayload(): ParameterDecorator {
    return (clazz, propertyKey, index) =>
        cloned.process([clazz, propertyKey, index], {});
}

const cloned = decoratorPool.newClone(AsPayload, AsBody)
    .fqn(FQN);
