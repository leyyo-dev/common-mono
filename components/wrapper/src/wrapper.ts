import {Wrap} from "./wrap";

import type {WrapperLike, WrapLike, WrapType} from "./index.types";
import type {ClassLike, Fnc, Obj} from "@leyyo/common";
import {WrapperError} from "./wrapper.error";

class Wrapper implements WrapperLike {

    constructor() {
    }

    private _create<V extends ClassLike|Fnc|string|Obj = Fnc>(type: WrapType, value: V): WrapLike<V> {
        return new Wrap<V>(type, value);
    }

    ofClass(clazz: ClassLike): WrapLike<ClassLike> {
        if (typeof clazz !== "function") {
            throw new WrapperError('Input is not class', {type: typeof clazz});
        }
        return this._create('class', clazz);
    }

    ofFunction(fn: Fnc): WrapLike<Fnc> {
        if (typeof fn !== "function") {
            throw new WrapperError('Input is not function', {type: typeof fn});
        }
        return this._create('function', fn);
    }

    ofInstance(instance: Obj): WrapLike<Obj> {
        if (!instance || typeof instance !== "object" || Array.isArray(instance)) {
            throw new WrapperError('Input is not instance', {type: typeof instance});
        }
        return this._create('instance', instance);
    }

    ofString(name: string): WrapLike<string> {
        if (typeof name !== "string") {
            throw new WrapperError('Input is not string', {type: typeof name});
        }
        return this._create('string', name);
    }



    is(wrap: any): boolean {
        return wrap && wrap instanceof Wrap;
    }
    isClass(wrap: any): boolean {
        return wrap && wrap instanceof Wrap && wrap.type === 'class';
    }
    isFunction(wrap: any): boolean {
        return wrap && wrap instanceof Wrap && wrap.type === 'function';
    }
    isString(wrap: any): boolean {
        return wrap && wrap instanceof Wrap && wrap.type === 'string';
    }
    isInstance(wrap: any): boolean {
        return wrap && wrap instanceof Wrap && wrap.type === 'instance';
    }

    asClass(wrap: any): ClassLike {
        return this.isClass(wrap) ? (wrap as WrapLike<ClassLike>).value : undefined;
    }
    asFunction<F extends Fnc = Fnc>(wrap: any): F {
        return this.isFunction(wrap) ? (wrap as WrapLike).value as F : undefined;
    }
    asString(wrap: any): string {
        return this.isString(wrap) ? (wrap as WrapLike<string>).value : undefined;
    }
    asInstance<I extends Obj = Obj>(wrap: any): I {
        return this.isInstance(wrap) ? (wrap as WrapLike<Obj>).value as I : undefined;
    }

    type(wrap: any): WrapType {
        if (wrap && wrap instanceof Wrap) {
            return wrap.type;
        }
        return undefined;
    }
    value<V extends ClassLike|Fnc|string|Obj = Fnc>(wrap: WrapLike<V>): V {
        if (wrap && wrap instanceof Wrap) {
            return wrap.value;
        }
        return undefined;
    }
}
export const wrapper: WrapperLike = new Wrapper();
