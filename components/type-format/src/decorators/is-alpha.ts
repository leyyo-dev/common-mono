import {decorator} from "@leyyo/core";
import {ValidatorPlaceHolder, validatorPool, ValidatorValue} from "@leyyo/validator";
import {ValidatorOpt, validatorUtils} from "@leyyo/validator";
import isAlpha from 'validator/lib/isAlpha';
import {AlphaOpt} from "./index-types";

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
export function IsAlpha(alpha?: ValidatorValue<AlphaOpt>, opt?: ValidatorOpt): PropertyDecorator;
export function IsAlpha(alpha?: ValidatorValue<AlphaOpt>, opt?: ValidatorOpt): ParameterDecorator;
export function IsAlpha(opt?: ValidatorOpt): PropertyDecorator;
export function IsAlpha(opt?: ValidatorOpt): ParameterDecorator;
export function IsAlpha(v1?: ValidatorValue<AlphaOpt>|ValidatorOpt, v2?: ValidatorOpt): PropertyDecorator | ParameterDecorator {
    return (clazz: object, property: PropertyKey, index?: number) => {
        const ins = deco.fork(clazz, property, index);
        const {constraint, opt} = validatorUtils.getValueOrOpt(v1, v2, ['locale', 'ignore']);

        validatorPool.add<[ValidatorValue<AlphaOpt>]>(
            ins, opt, [constraint],
            (current, constraints, ctx) => {
                if (typeof current === 'string') {
                    const custom = validatorUtils.getValue(ctx.req, constraints[0], {});
                    if (!isAlpha(current, custom?.locale, {ignore: custom?.ignore})) {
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
const deco = decorator.addIdentifier(IsAlpha, ['field', 'parameter']);
deco.addKeyword('validator', 'ph:field', 'ph:deco', 'ph:current');