import { Fqn, Injectable, OnBootstrap } from '@leyyo/core';

/** A hook in a class with no class decorator: nothing creates it, so it would never run. */
export class LateWarmer {
  /** Warms the cache. */
  @OnBootstrap()
  warm(): void {
    LateWarmer.warmed += 1;
  }

  /** How often `warm` ran. */
  static warmed = 0;
}

/** The entry of a unit loaded while the application runs. */
@Fqn('starttest.unit.LateEntry')
@Injectable()
export class LateEntry {}
