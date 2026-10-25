import {ColorGroup} from "./group";
import {ColorTone} from "./tone";

export type ColorTuple = [string, string];
export type ColorRgbTuple = [number, number, number, number?]; // Red, Green, Blue, Alpha?
export type ColorHslTuple = [number, number, number]; // Hue, Saturation, Lightness
export type ColorLabTuple = [number, number, number]; // Lightness, A, B
export interface ColorItemBasic {
  color: string; // color
  bgColor: string; // bg
  name: string; // name
  groups: ColorGroup[]; // group
  tone?: ColorTone; // tone
  aliases?: string[]; // alias
}

export interface ColorItemPredefined {
  c: string; // color
  b: string; // bg
  n: string; // name
  g: ColorGroup[]; // group
  t: ColorTone; // tone
  a: string[]; // alias
}
export interface ColorItem extends ColorItemPredefined {
  r: ColorRgbTuple, // rgb
  l: ColorRgbTuple, // color
  u: boolean; // is used
}
export interface ColorHandlerLike {
  next(sensitive?: boolean): ColorItemBasic;
  byRef(ref?: string): ColorItemBasic;
  byHex(hex?: string): ColorItemBasic;
}

export interface ColorFixedItem {
  name: string;
  hex: string;
  isAuto: boolean;
}
export interface ColorFixedLike {
  has(name: string): boolean;
  get(name: string): ColorFixedItem | undefined;
  add(name: string): void;
  add(name: string, hex: string): void;
  add(name: string, hex: string, sensitive: boolean): void;
  add(name: string, sensitive: boolean): void;
  remove(name: string): boolean;
  list(): Array<ColorFixedItem>;
}

export interface ColorRepoLike {
  has(hex: string): boolean;
  get(hex: string): ColorItemBasic | undefined;
  $get(hex: string): ColorItem | undefined;
  $byIndex(index: number): ColorItem | undefined;
  getByIndex(index: number): ColorItemBasic | undefined;
  get size(): number;
  shuffle(): void;
  add(item: ColorItemBasic, shuffle?: boolean): void;
  remove(hex: string, force?: boolean): boolean;
  $toBasic(item: ColorItem): ColorItemBasic;
  list(): Array<ColorItemBasic>;
}

export interface ColorUtilLike {

  hex2Rgb(hex: string): ColorRgbTuple;
  hex2Hsl(hex: string): ColorHslTuple;
  hex2Lab(hex: string): ColorLabTuple;

  rgb2Hex(rgb: ColorRgbTuple): string;
  rgb2Hsl(rgb: ColorRgbTuple): ColorHslTuple;
  rgb2lab(rgb: ColorRgbTuple): ColorRgbTuple;

  hsl2Hex(hsl: ColorHslTuple): string;
  hsl2Rgb(hsl: ColorHslTuple): ColorRgbTuple;
  hsl2Lab(hsl: ColorHslTuple): ColorLabTuple;

  isHex(hex: string): boolean;
  deltaE(labA: ColorRgbTuple, labB: ColorRgbTuple): number;
}

export interface ColorConfigLike {
  deltaThreshold : number
}
