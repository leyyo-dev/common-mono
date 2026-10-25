import {$is, $repo} from "@leyyo/common";
import {predefinedColors} from "./predefined-colors";
import {colorUtil} from "./color.util";

import type {ColorItem, ColorItemBasic, ColorRepoLike} from "./index.types";
import {ColorGroupItems} from "./group";
import {ColorToneItems} from "./tone";

class ColorRepo implements ColorRepoLike {
  private readonly _items = $repo.newMap<string, ColorItem>();
  private _codes = [] as string[];
  private _size: number;

  constructor() {
    predefinedColors.forEach(item => {
      const created = {...item} as ColorItem;
      created.r = colorUtil.hex2Rgb(created.c);
      created.l = colorUtil.rgb2lab(created.r);

      this._items.set(created.c, created);
    });
    this._size = this._items.size;
    this._codes = Array.from(this._items.keys());
    // clear
    predefinedColors.splice(0, predefinedColors.length);
  }

  get size(): number {
    return this._size;
  }
  shuffle(): void {
    const items = Object.values(Object.fromEntries(this._items.entries()));
    this._items.clear();
    for (let i = this._size - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const swap = items[i];
      items[i] = items[j];
      items[j] = swap;
    }
    items.forEach(item => {
      this._items.set(item.c, item);
    });
    this._size = this._items.size;
    this._codes = Array.from(this._items.keys());
  }

  add(item: ColorItemBasic, shuffle?: boolean): void {
    const created = {} as ColorItem;
    if ( !$is.object(item)) {
      throw new Error('Invalid item');
    }
    if ( !$is.text(item.color) && !colorUtil.isHex(item.color)) {
      throw new Error('Invalid color');
    }
    if (this._items.has(item.color)) {
      throw new Error('Duplicated color');
    }
    created.c = item.color;

    if ( !$is.text(item.bgColor) && !colorUtil.isHex(item.bgColor)) {
      throw new Error('Invalid bg color');
    }
    created.b = item.bgColor;

    if ( !$is.text(item.name)) {
      throw new Error('Invalid name');
    }
    created.n = item.name;

    created.g = [];
    if ($is.empty(item.groups)) {
      // nothing
    }
    else if ( !Array.isArray(item.groups)) {
      throw new Error('Invalid groups, not array');
    }
    else {
      item.groups.forEach((g, index) => {
        if (!$is.literal(g, ColorGroupItems)) {
          throw new Error(`Invalid group item, index: ${index}, group: ${g}`);
        }
        if ( !created.g.includes(g)) {
          created.g.push(g);
        }
      })
    }
    if ( !$is.empty(item.tone) && !$is.literal(item.tone, ColorToneItems)) {
      throw new Error(`Invalid tone, tone: ${item.tone}`);
    }
    created.a = [] as string[];
    if ($is.empty(item.aliases)) {
      // nothing
    }
    else if ( !Array.isArray(item.aliases)) {
      throw new Error('Invalid aliases, not array');
    }
    else {
      item.aliases.forEach((n, index) => {
        if ( !$is.text(n)) {
          throw new Error(`Invalid alias item, index: ${index}`);
        }
        if (item.name !== n && !created.a.includes(n)) {
          created.a.push(n);
        }
      })
    }
    created.r = colorUtil.hex2Rgb(created.c);
    created.l = colorUtil.rgb2lab(created.r);

    this._items.set(created.c, created);

    if (shuffle) {
      this.shuffle();
    }
    else {
      this._size = this._items.size;
      this._codes = Array.from(this._items.keys());
    }
  }

  $toBasic(item: ColorItem): ColorItemBasic {
    return {
      color: item.c,
      bgColor: item.b,
      name: item.n,
      groups: item.g,
      tone: item.t,
      aliases: item.a,
    } as ColorItemBasic
  }

  list(): Array<ColorItemBasic> {
    return Array.from(this._items.values()).map(item => this.$toBasic(item));
  }

  remove(hex: string, force?: boolean): boolean {
    if (this.has(hex)) {
      const item = this._items.get(hex) as ColorItem;
      if (item.u && !force) {
        throw new Error('Color item is already used!');
      }
      this._items.delete(hex);
      this._size = this._items.size;
      this._codes = Array.from(this._items.keys());
      return true;
    }
    return false;
  }

  get(hex: string): ColorItemBasic | undefined {
    return this.has(hex) ? this.$toBasic(this._items.get(hex) as ColorItem) : undefined;
  }
  $get(hex: string): ColorItem | undefined {
    return this.has(hex) ? this._items.get(hex) as ColorItem : undefined;
  }
  $byIndex(index: number): ColorItem | undefined {
    if (!$is.nonNegativeInteger(index)) {
      return undefined;
    }
    const color = this._codes[index];
    return color ? this.$get(color) : undefined;
  }
  getByIndex(index: number): ColorItemBasic | undefined {
    if (!$is.nonNegativeInteger(index)) {
      return undefined;
    }
    const color = this._codes[index];
    return color ? this.get(color) : undefined;
  }

  has(hex: unknown): boolean {
    return ( !!hex && typeof hex === 'string' && this._items.has(hex));
  }
}

export const colorRepo: ColorRepoLike = new ColorRepo();
