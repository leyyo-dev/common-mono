import {decorator} from "@leyyo/core";
import {ValidatorPlaceHolder, validatorPool} from "@leyyo/validator";
import {ValidatorOpt, validatorUtils} from "@leyyo/validator";
import isBIC from 'validator/lib/isBIC';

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
export function IsBic(opt?: ValidatorOpt): PropertyDecorator;
export function IsBic(opt?: ValidatorOpt): ParameterDecorator;
export function IsBic(opt?: ValidatorOpt): PropertyDecorator | ParameterDecorator {
    return (clazz: object, property: PropertyKey, index?: number) => {
        const ins = deco.fork(clazz, property, index);

        validatorPool.add(
            ins, opt, [],
            (current, constraints, ctx) => {
                if (typeof current === 'string') {
                    if (!isBIC(current)) {
                        return validatorUtils.failedMessage<P>('{field} must be ascii', {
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
const deco = decorator.addIdentifier(IsBic, ['field', 'parameter']);
deco.addKeyword('validator', 'ph:field', 'ph:deco', 'ph:current');