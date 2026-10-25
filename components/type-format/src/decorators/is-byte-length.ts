import {decorator} from "@leyyo/core";
import {ValidatorPlaceHolder, validatorPool, ValidatorValue} from "@leyyo/validator";
import {ValidatorOpt, validatorUtils} from "@leyyo/validator";
import isByteLength from 'validator/lib/isByteLength';
import {ByteLengthOpt} from "./index-types";

type P = ValidatorPlaceHolder;
/**
 * Checks if size exceeds max limit
 *
 * Ignored
 * - empty
 *
 * Conditions
 * - string
 */
export function IsByteLength(alpha?: ValidatorValue<ByteLengthOpt>, opt?: ValidatorOpt): PropertyDecorator;
export function IsByteLength(alpha?: ValidatorValue<ByteLengthOpt>, opt?: ValidatorOpt): ParameterDecorator;
export function IsByteLength(opt?: ValidatorOpt): PropertyDecorator;
export function IsByteLength(opt?: ValidatorOpt): ParameterDecorator;
export function IsByteLength(v1?: ValidatorValue<ByteLengthOpt>|ValidatorOpt, v2?: ValidatorOpt): PropertyDecorator | ParameterDecorator {
    return (clazz: object, property: PropertyKey, index?: number) => {
        const ins = deco.fork(clazz, property, index);
        const {constraint, opt} = validatorUtils.getValueOrOpt(v1, v2, ['min', 'max']);

        validatorPool.add<[ValidatorValue<ByteLengthOpt>]>(
            ins, opt, [constraint],
            (current, constraints, ctx) => {
                if (typeof current === 'string') {
                    const custom = validatorUtils.getValue(ctx.req, constraints[0], {});
                    if (!isByteLength(current, custom)) {
                        return validatorUtils.failedMessage<P>('{field} must be alpha', {
                            field: ctx.field,
                            deco: ctx.deco.name,
                        });
                    }
                }
                return validatorUtils.success();
            }

        );
    }
}
const deco = decorator.addIdentifier(IsByteLength, ['field', 'parameter']);
deco.addKeyword('validator', 'ph:field', 'ph:deco', 'ph:current');