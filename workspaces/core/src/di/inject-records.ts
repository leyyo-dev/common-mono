import { CommonConfig } from '../config/common.config.ts';
import { config } from '../config/engine.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import { injectIdOf, typeRecords } from '../pipeline/type-records.ts';
import { findByFqn, peekFqn } from '../registry/fqn.ts';
import { registry, type AnyClass } from '../registry/registry.ts';
import { classSources } from './class-sources.ts';
import { injectableDef } from './container.ts';
import type { InjectionKey } from './token.ts';

/** The `inject()` reads `leyyo gen` recorded, resolved to the classes of the application. */
interface InjectReads {
  /**
   * The classes `cls` reads with `inject()` while it is constructed: an FQN names its class, `#`
   * and a name the one `@Injectable` class without an FQN of that name. A name two such classes
   * share names none, and neither has reads then: the record may be of the other one.
   */
  classesOf(cls: AnyClass): readonly AnyClass[];
  /** Where `owner` reads `target` (`src/orders.service.ts:7`); `undefined` when not recorded. */
  whereOf(owner: AnyClass, target: InjectionKey): string | undefined;
}

/**
 * The records of the `inject()` reads for the cycle check of the start (common-1714,
 * common-1778): `injects` and `injectSites` of `types.json`, which `leyyo gen` writes for every
 * class, with an FQN or with `@Injectable()` alone.
 */
export interface InjectRecords {
  /**
   * The reads as recorded now. On a developer machine an application without a `types.json` is
   * the developer warning `leyyo.core.di.records.missing`: without the records a cycle of `inject()`
   * reads is found only by the first call that creates its classes, so the start says it.
   */
  read(): InjectReads;
}

class InjectRecordsImpl implements InjectRecords {
  read(): InjectReads {
    const injectables = registry.classesBy(injectableDef);
    if (injectables.length > 0 && this._isLocal() && !typeRecords.hasAppFile()) {
      developerWarnings.warn(
        'leyyo.core.di.records.missing',
        'The application has no types.json of leyyo gen, so the start cannot find a cycle of inject() reads; the first call that creates its classes fails instead',
        {
          file: 'assets/leyyo/types.json',
          hint: 'The start reads which classes each class takes with inject() from the records of leyyo gen, without creating any; without the file it sees none of them.',
          fix: 'Run leyyo gen in the application (npm run dev and npm run build run it) and keep src/assets/leyyo/types.json; the build copies it to dist/assets/leyyo.',
        },
      );
    }
    const byName = new Map<string, AnyClass[]>();
    for (const cls of injectables) {
      if (peekFqn(cls) === undefined && cls.name !== '') {
        byName.set(cls.name, [...(byName.get(cls.name) ?? []), cls]);
      }
    }
    const isShared = (cls: AnyClass): boolean =>
      peekFqn(cls) === undefined && (byName.get(cls.name)?.length ?? 0) > 1;
    const classOf = (id: string): AnyClass | undefined => {
      if (id.startsWith('#')) {
        const found = byName.get(id.slice(1));
        return found?.length === 1 ? found[0] : undefined;
      }
      const target = findByFqn(id);
      return typeof target === 'function' ? (target as AnyClass) : undefined;
    };
    return {
      classesOf: (cls) =>
        isShared(cls)
          ? []
          : typeRecords.injectsOf(cls).flatMap((id) => {
              const target = classOf(id);
              return target === undefined || isShared(target) ? [] : [target];
            }),
      whereOf: (owner, target) =>
        typeof target === 'function' && injectIdOf(target) !== undefined
          ? typeRecords.injectSiteOf(owner, target)
          : undefined,
    };
  }

  /** Whether the application runs on a developer machine (`IS_LOCAL`). */
  private _isLocal(): boolean {
    return config.isLoaded && config.get(CommonConfig).isLocal;
  }
}

/** The records of the `inject()` reads for the cycle check of the start. */
export const injectRecords: InjectRecords = new InjectRecordsImpl();

/**
 * Whether the classes record where they were defined (`classSources`, common-1720): a developer
 * machine. Before the config loads the sources are read as they are, once; the classes of an
 * application are decorated when its modules are imported, before the start loads the config.
 */
let peeked: boolean | undefined;
classSources.useProbe(() => {
  if (config.isLoaded) {
    return config.get(CommonConfig).isLocal;
  }
  peeked ??= config.$leyyo.peek(CommonConfig)?.isLocal === true;
  return peeked;
});
