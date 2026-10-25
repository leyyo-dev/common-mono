import {Builder, type BuilderAny} from "@leyyo/builder";

import type {ColorConfigLike} from "./index.types";

export class ColorConfig implements ColorConfigLike {
  // noinspection JSUnusedGlobalSymbols
  static get builder(): BuilderAny<ColorConfigLike> {
    const builder = Builder.build<ColorConfigLike>(colorConfig) as BuilderAny<ColorConfigLike>;
    builder.$callback(data => {
      for (const [k, v] of Object.entries(data)) {
        colorConfig[k as keyof ColorConfigLike] = v;
      }
    })
    return builder;
  }
  readonly deltaThreshold: number = 10;
}
export let colorConfig: ColorConfigLike = new ColorConfig();

