import {colorHandler} from "./color.handler";
import {colorRepo} from "./color.repo";
import {colorUtil} from "./color.util";
import {$assert, $is, $repo} from "@leyyo/common";

import type {ColorFixedItem, ColorFixedLike} from "./index.types";

class ColorFixed implements ColorFixedLike {
  private readonly _items = $repo.newMap<string, ColorFixedItem>();

  private _toBasic(item: ColorFixedItem): ColorFixedItem {
    return {...item};
  }
  add(name: string, p1?: string|boolean, p2?: boolean): void {
    $assert.text(name, {field: 'color.fixed.name'});
    if (this._items.has(name)) {
      throw new Error('Duplicated fixed name');
    }
    let hex: string|undefined = undefined;
    let sensitive: boolean = false;
    if (typeof p1 === 'string') {
      hex = p1;
      if (typeof p2 === 'boolean') {
        sensitive = p2;
      }
    }
    else if (typeof p1 === 'boolean') {
      sensitive = p1;
    }
    if (!$is.empty(hex)) {
      if (!$is.text(hex)) {
        throw new Error('Invalid hex color');
      }
      if (!colorUtil.isHex(hex as string)) {
        throw new Error('Color is not a hex: ' + hex);
      }
      if (!colorRepo.has(hex as string)) {
        throw new Error('Color not found: ' + hex);
      }
    }
    else {
      hex = undefined;
    }

    let isAuto = false;
    if (!hex) {
      const basic = colorHandler.next(sensitive);
      hex = basic.color;
      isAuto = true;
    }
    this._items.set(name, {name, hex: hex as string, isAuto})
  }

  list(): Array<ColorFixedItem> {
    return Array.from(this._items.values()).map(item => this._toBasic(item));
  }

  remove(name: string): boolean {
    if (this.has(name)) {
      this._items.delete(name);
      return true;
    }
    return false;
  }

  get(name: string): ColorFixedItem | undefined {
    return this.has(name) ? this._toBasic(this._items.get(name) as ColorFixedItem) : undefined;
  }

  has(name: unknown): boolean {
    return (!!name && typeof name === 'string' && this._items.has(name));
  }
}
export const colorFixed: ColorFixedLike = new ColorFixed();
