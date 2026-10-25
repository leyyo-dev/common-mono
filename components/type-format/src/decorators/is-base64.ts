import {decorator} from "@leyyo/core";
import {ValidatorPlaceHolder, validatorPool, ValidatorValue} from "@leyyo/validator";
import {ValidatorOpt, validatorUtils} from "@leyyo/validator";
import isBase64 from 'validator/lib/isBase64';
import {AlphaOpt, Base64Opt} from "./index-types";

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
export function IsBase64(alpha?: ValidatorValue<Base64Opt>, opt?: ValidatorOpt): PropertyDecorator;
export function IsBase64(alpha?: ValidatorValue<Base64Opt>, opt?: ValidatorOpt): ParameterDecorator;
export function IsBase64(opt?: ValidatorOpt): PropertyDecorator;
export function IsBase64(opt?: ValidatorOpt): ParameterDecorator;
export function IsBase64(v1?: ValidatorValue<Base64Opt>|ValidatorOpt, v2?: ValidatorOpt): PropertyDecorator | ParameterDecorator {
    return (clazz: object, property: PropertyKey, index?: number) => {
        const ins = deco.fork(clazz, property, index);
        const {constraint, opt} = validatorUtils.getValueOrOpt(v1, v2, ['urlSafe']);

        validatorPool.add<[ValidatorValue<Base64Opt>]>(
            ins, opt, [constraint],
            (current, constraints, ctx) => {
                if (typeof current === 'string') {
                    const custom = validatorUtils.getValue(ctx.req, constraints[0], {});
                    if (!isBase64(current, {urlSafe: custom?.urlSafe})) {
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
const deco = decorator.addIdentifier(IsBase64, ['field', 'parameter']);
deco.addKeyword('validator', 'ph:field', 'ph:deco', 'ph:current');