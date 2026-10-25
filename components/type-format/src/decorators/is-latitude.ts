import {decorator} from "@leyyo/core";
import {ValidatorPlaceHolder, validatorPool, ValidatorValue} from "@leyyo/validator";
import {ValidatorOpt, validatorUtils} from "@leyyo/validator";
import isLatLongValidator from 'validator/lib/isLatLong';

type P = ValidatorPlaceHolder;

/**
 * Checks if size exceeds max limit
 *
 * Ignored
 * - empty
 *
 * Conditions
 * - string
 * - number
 */
export function IsLatitude(checkDms?: ValidatorValue<boolean>, opt?: ValidatorOpt): PropertyDecorator;
export function IsLatitude(checkDms?: ValidatorValue<boolean>, opt?: ValidatorOpt): ParameterDecorator;
export function IsLatitude(opt?: ValidatorOpt): PropertyDecorator;
export function IsLatitude(opt?: ValidatorOpt): ParameterDecorator;
export function IsLatitude(v1?: ValidatorValue<boolean>|ValidatorOpt, v2?: ValidatorOpt): PropertyDecorator | ParameterDecorator {
    return (clazz: object, property: PropertyKey, index?: number) => {
        const ins = deco.fork(clazz, property, index);
        const {constraint, opt} = validatorUtils.getValueOrOpt(v1, v2);

        validatorPool.add<[ValidatorValue<boolean>]>(
            ins, opt, [constraint],
            (current, constraints, ctx) => {
                if (typeof current === 'string' || typeof current === 'number') {
                    const checkDMS = validatorUtils.getValue(ctx.req, constraints[0], false);
                    if (!isLatLongValidator(`${current},0`, {checkDMS})) {
                        return validatorUtils.failedMessage<P>('{field} must be latitude', {
                            field: ctx.field,
                            deco: ctx.deco.name,
                        });
                    }
                }
                return validatorUtils.success();
            },
        );
    }
}
const deco = decorator.addIdentifier(IsLatitude, ['field', 'parameter']);
deco.addKeyword('validator', 'ph:field', 'ph:deco', 'ph:current');