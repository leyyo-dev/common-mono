import {colorUtil} from "./color.util";
import {colorRepo} from "./color.repo";
import {colorConfig} from "./color.config";

import type {ColorHandlerLike, ColorItem, ColorItemBasic, ColorTuple} from "./index.types";
import {$is} from "@leyyo/common";
import {colorFixed} from "./color.fixed";

class ColorHandler implements ColorHandlerLike {
  private _prev: string;
  private _index = -1;

  private _fromHistory(history: Array<[ColorItem, number]>): ColorItemBasic {
    let maxDiff = 0;
    let maxItem = history[0][0];
    history.forEach(tuple => {
      const [item, diff] = tuple;
      if (diff > maxDiff) {
        maxItem = item;
        maxDiff = diff;
      }
    });
    return colorRepo.$toBasic(maxItem);
  }

  private _next(sensitive: boolean, history: Array<[ColorItem, number]>): ColorItemBasic {
    if (history.length > 10) {
      return this._fromHistory(history);
    }
    this._index++;
    if (this._index >= colorRepo.size) {
      this._index = 0;
    }
    let item = colorRepo.$byIndex(this._index);
    if ( !item) {
      return this._next(sensitive, history);
    }
    if (this._prev) {
      const old = colorRepo.$get(this._prev) as ColorItem;
      const diff = colorUtil.deltaE(old.l, item.l);
      if (diff > colorConfig.deltaThreshold) {
        history.push([item, diff]);
        return this._next(sensitive, history);
      }
    }
    this._prev = item.c;
    return colorRepo.$toBasic(item);
  }

  next(sensitive?: boolean): ColorItemBasic {
    return this._next(sensitive, []);
  }
  byRef(ref?: string): ColorItemBasic {
    if ($is.text(ref) && colorFixed.has(ref)) {
      const fixed = colorFixed.get(ref);
      return colorRepo.has(fixed.hex) ? colorRepo.get(fixed.hex): this.next();
    }
    return this.next();
  }
  byHex(hex?: string): ColorItemBasic {
    if ($is.text(hex)) {
      return colorRepo.has(hex) ? colorRepo.get(hex): this.next();
    }
    return this.next();
  }
}

export const colorHandler: ColorHandlerLike = new ColorHandler();
