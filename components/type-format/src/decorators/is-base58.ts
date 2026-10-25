import {decorator} from "@leyyo/core";
import {ValidatorPlaceHolder, validatorPool} from "@leyyo/validator";
import {ValidatorOpt, validatorUtils} from "@leyyo/validator";
import isBase58 from 'validator/lib/isBase58';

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
export function IsBase58(opt?: ValidatorOpt): PropertyDecorator;
export function IsBase58(opt?: ValidatorOpt): ParameterDecorator;
export function IsBase58(opt?: ValidatorOpt): PropertyDecorator | ParameterDecorator {
    return (clazz: object, property: PropertyKey, index?: number) => {
        const ins = deco.fork(clazz, property, index);

        validatorPool.add(
            ins, opt, [],
            (current, constraints, ctx) => {
                if (typeof current === 'string') {
                    if (!isBase58(current)) {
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
const deco = decorator.addIdentifier(IsBase58, ['field', 'parameter']);
deco.addKeyword('validator', 'ph:field', 'ph:deco', 'ph:current');