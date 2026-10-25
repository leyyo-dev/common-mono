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
 */
export function IsLatLong(checkDms?: ValidatorValue<boolean>, opt?: ValidatorOpt): PropertyDecorator;
export function IsLatLong(checkDms?: ValidatorValue<boolean>, opt?: ValidatorOpt): ParameterDecorator;
export function IsLatLong(opt?: ValidatorOpt): PropertyDecorator;
export function IsLatLong(opt?: ValidatorOpt): ParameterDecorator;
export function IsLatLong(v1?: ValidatorValue<boolean>|ValidatorOpt, v2?: ValidatorOpt): PropertyDecorator | ParameterDecorator {
    return (clazz: object, property: PropertyKey, index?: number) => {
        const ins = deco.fork(clazz, property, index);
        const {constraint, opt} = validatorUtils.getValueOrOpt(v1, v2);

        validatorPool.add<[ValidatorValue<boolean>]>(
            ins, opt, [constraint],
            (current, constraints, ctx) => {
                if (typeof current === 'string') {
                    const checkDMS = validatorUtils.getValue(ctx.req, constraints[0], false);
                    if (!isLatLongValidator(current, {checkDMS})) {
                        return validatorUtils.failedMessage<P>('{field} must be lat-long pair', {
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
const deco = decorator.addIdentifier(IsLatLong, ['field', 'parameter']);
deco.addKeyword('validator', 'ph:field', 'ph:deco', 'ph:current');