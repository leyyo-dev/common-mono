import {decorator} from "@leyyo/core";
import {ValidatorPlaceHolder, validatorPool, ValidatorValue} from "@leyyo/validator";
import {ValidatorOpt, validatorUtils} from "@leyyo/validator";
import isAlphanumeric from 'validator/lib/isAlphanumeric';
import {AlphanumericOpt} from "./index-types";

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
export function IsAlphanumeric(alpha?: ValidatorValue<AlphanumericOpt>, opt?: ValidatorOpt): PropertyDecorator;
export function IsAlphanumeric(alpha?: ValidatorValue<AlphanumericOpt>, opt?: ValidatorOpt): ParameterDecorator;
export function IsAlphanumeric(opt?: ValidatorOpt): PropertyDecorator;
export function IsAlphanumeric(opt?: ValidatorOpt): ParameterDecorator;
export function IsAlphanumeric(v1?: ValidatorValue<AlphanumericOpt>|ValidatorOpt, v2?: ValidatorOpt): PropertyDecorator | ParameterDecorator {
    return (clazz: object, property: PropertyKey, index?: number) => {
        const ins = deco.fork(clazz, property, index);
        const {constraint, opt} = validatorUtils.getValueOrOpt(v1, v2, ['locale', 'ignore']);

        validatorPool.add<[ValidatorValue<AlphanumericOpt>]>(
            ins, opt, [constraint],
            (current, constraints, ctx) => {
                if (typeof current === 'string') {
                    const custom = validatorUtils.getValue(ctx.req, constraints[0], {});
                    if (!isAlphanumeric(current, custom?.locale, {ignore: custom?.ignore})) {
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
const deco = decorator.addIdentifier(IsAlphanumeric, ['field', 'parameter']);
deco.addKeyword('validator', 'ph:field', 'ph:deco', 'ph:current');