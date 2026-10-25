import {$is} from "@leyyo/common";

import {ColorHslTuple, ColorLabTuple, ColorRgbTuple, ColorUtilLike} from "./index.types";

class ColorUtil implements ColorUtilLike {
  private readonly _rgbHex = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i;
  private readonly _isHex = /^#[0-9A-F]{6}[0-9a-f]{0,2}$/i;

  private _numToHex(num: number): string {
    const hex = num.toString(16);
    return hex.length == 1 ? "0" + hex : hex;
  }
  private _hueToRgbItem(p: number, q: number, t: number): number {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  }

  hex2Rgb(hex: string): ColorRgbTuple {
    var result = this._rgbHex.exec(hex.toLowerCase());
    return result ? [parseInt(result[1], 16), parseInt(result[2], 16), parseInt(result[3], 16)] : [-1, -1, -1];
  }
  hex2Hsl(hex: string): ColorHslTuple {
    return this.rgb2Hsl(this.hex2Rgb(hex));
  }
  hex2Lab(hex: string): ColorLabTuple {
    return this.rgb2lab(this.hex2Rgb(hex));
  }

  rgb2Hex(rgb: ColorRgbTuple): string {
    while (rgb.length > 3) {
      rgb.pop();
    }
    return "#" + rgb.map(num => this._numToHex(num)).join('').toUpperCase();
  }
  rgb2Hsl(rgb: ColorRgbTuple): ColorHslTuple {
    rgb = rgb.map(item => item/255) as ColorRgbTuple;
    const [r, g, b] = rgb;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);

    let h = (max + min) / 2;
    let s = h;
    let l = h;

    if (max === min) {
      // Achromatic
      return [0, 0, l];
    }

    const diff = max - min;
    s = l > 0.5 ? diff / (2 - max - min) : diff / (max + min);
    switch (max) {
      case r:
        h = (g - b) / diff + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / diff + 2;
        break;
      case b:
        h = (r - g) / diff + 4;
        break;
    }
    return [Math.round(360 * (h / 6)), Math.round(s * 100), Math.round(l * 100)];
  }
  rgb2lab(rgb: ColorRgbTuple): ColorLabTuple {
    let r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255, x, y, z;
    r = (r > 0.04045) ? Math.pow((r + 0.055) / 1.055, 2.4) : r / 12.92;
    g = (g > 0.04045) ? Math.pow((g + 0.055) / 1.055, 2.4) : g / 12.92;
    b = (b > 0.04045) ? Math.pow((b + 0.055) / 1.055, 2.4) : b / 12.92;
    x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
    y = (r * 0.2126 + g * 0.7152 + b * 0.0722);
    z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
    x = (x > 0.008856) ? Math.pow(x, 1/3) : (7.787 * x) + 16/116;
    y = (y > 0.008856) ? Math.pow(y, 1/3) : (7.787 * y) + 16/116;
    z = (z > 0.008856) ? Math.pow(z, 1/3) : (7.787 * z) + 16/116;
    return [(116 * y) - 16, 500 * (x - y), 200 * (y - z)]
  }

  hsl2Hex(hsl: ColorHslTuple): string {
    return this.rgb2Hex(this.hsl2Rgb(hsl));
  }
  hsl2Rgb(hsl: ColorHslTuple): ColorRgbTuple {
    const [h, s, l] = hsl.map(item => item / 100) as Hsl;

    let r, g, b;

    if (s === 0) {
      return [l, l, l];
    }


    let q =
        l < 0.5
            ? l * (1 + s)
            : l + s - l * s;
    let p = 2 * l - q;

    r = Math.round(this._hueToRgbItem(p, q, h + 1 / 3) * 255);
    g = Math.round(this._hueToRgbItem(p, q, h) * 255);
    b = Math.round(this._hueToRgbItem(p, q, h - 1 / 3) * 255);

    return [r, g, b];
  }
  hsl2Lab(hsl: ColorHslTuple): ColorLabTuple {
    return this.rgb2lab(this.hsl2Rgb(hsl));
  }

  isHex(hex: string): boolean {
    return $is.text(hex) && this._isHex.test(hex);
  }
  deltaE(labA: ColorRgbTuple, labB: ColorRgbTuple): number {
    const deltaL = labA[0] - labB[0];
    const deltaA = labA[1] - labB[1];
    const deltaB = labA[2] - labB[2];
    let c1 = Math.sqrt(labA[1] * labA[1] + labA[2] * labA[2]);
    let c2 = Math.sqrt(labB[1] * labB[1] + labB[2] * labB[2]);
    let deltaC = c1 - c2;
    let deltaH = deltaA * deltaA + deltaB * deltaB - deltaC * deltaC;
    deltaH = deltaH < 0 ? 0 : Math.sqrt(deltaH);
    let sc = 1.0 + 0.045 * c1;
    let sh = 1.0 + 0.015 * c1;
    let deltaLKlsl = deltaL / (1.0);
    let deltaCkcsc = deltaC / (sc);
    let deltaHkhsh = deltaH / (sh);
    let i = deltaLKlsl * deltaLKlsl + deltaCkcsc * deltaCkcsc + deltaHkhsh * deltaHkhsh;
    return i < 0 ? 0 : Math.sqrt(i);
  }

}
export const colorUtil = new ColorUtil();
