import { CommonConfig } from '../config/common.config.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { config } from '../config/engine.ts';
import { deployment } from '../config/deployment.ts';
import { logger } from '../log/logger.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import { injectIdOf, typeRecords } from '../pipeline/type-records.ts';
import { findByFqn, peekFqn } from '../registry/fqn.ts';
import { packageAssets } from '../registry/package-assets.ts';
import { registry, type AnyClass } from '../registry/registry.ts';
import { classSources } from './class-sources.ts';
import { injectableDef } from './container.ts';
import { Token, type InjectionKey } from './token.ts';

/** The `inject()` reads `leyyo extract` recorded, resolved to the classes of the application. */
interface InjectReads {
  /**
   * The keys `cls` reads with `inject()` while it is constructed: an FQN names its class or its
   * token (`inject(MAILER)`, common-1776), `#` and a name the one `@Injectable` class without an FQN
   * of that name. A name two such classes share names none, and neither has reads then: the record
   * may be of the other one.
   */
  keysOf(cls: AnyClass): readonly InjectionKey[];
  /** Where `owner` reads `target` (`src/orders.service.ts:7`); `undefined` when not recorded. */
  whereOf(owner: AnyClass, target: InjectionKey): string | undefined;
}

/**
 * The records of the `inject()` reads for the cycle check of the start (common-1714,
 * common-1778): `injects` and `injectSites` of `types.json`, which `leyyo extract` writes for every
 * class, with an FQN or with `@Injectable()` alone.
 */
export interface InjectRecords {
  /**
   * The reads as recorded now. On a developer machine an application without a `types.json` is
   * the developer warning `leyyo.core.di.records.missing`: without the records a cycle of `inject()`
   * reads is found only by the first call that creates its classes, so the start says it.
   */
  read(): InjectReads;
  /** Forgets that the start without `types.json` was logged. Only for tests. */
  $testReset(): void;
}

class InjectRecordsImpl implements InjectRecords {
  private _isMissingLogged = false;

  $testReset(): void {
    this._isMissingLogged = false;
  }

  read(): InjectReads {
    const injectables = registry.classesBy(injectableDef);
    if (injectables.length > 0 && !this._isLocal() && this._isDeployed()) {
      this._checkMissing();
    }
    if (injectables.length > 0 && this._isLocal() && !typeRecords.hasAppFile()) {
      developerWarnings.warn(
        'leyyo.core.di.records.missing',
        'The application has no types.json of leyyo extract, so the start cannot find a cycle of inject() reads; the first call that creates its classes fails instead',
        {
          file: 'assets/leyyo/types.json',
          lookedIn: packageAssets.appDir,
          hint: 'The start reads which classes each class takes with inject() from the records of leyyo extract, without creating any; without the file it sees none of them.',
          fix: 'Run leyyo extract in the application (npm run dev and npm run build run it) and keep src/assets/leyyo/types.json; the build copies it to dist/assets/leyyo.',
        },
      );
    }
    const byName = new Map<string, AnyClass[]>();
    for (const cls of injectables) {
      if (peekFqn(cls) === undefined && cls.name !== '') {
        byName.set(cls.name, [...(byName.get(cls.name) ?? []), cls]);
      }
    }
    if (this._isLocal() && typeRecords.hasAppFile()) {
      this._warnShared(byName);
    }
    const isShared = (cls: AnyClass): boolean =>
      peekFqn(cls) === undefined && (byName.get(cls.name)?.length ?? 0) > 1;
    const keyOf = (id: string): InjectionKey | undefined => {
      if (id.startsWith('#')) {
        const found = byName.get(id.slice(1));
        return found?.length === 1 ? found[0] : undefined;
      }
      // A class, or a token: its factory's dependencies carry the cycle on (common-1776).
      const target = findByFqn(id);
      return typeof target === 'function' || target instanceof Token
        ? (target as InjectionKey)
        : undefined;
    };
    return {
      keysOf: (cls) =>
        isShared(cls)
          ? []
          : typeRecords.injectsOf(cls).flatMap((id) => {
              const target = keyOf(id);
              return target === undefined || (typeof target === 'function' && isShared(target))
                ? []
                : [target];
            }),
      whereOf: (owner, target) =>
        injectIdOf(target) !== undefined ? typeRecords.injectSiteOf(owner, target) : undefined,
    };
  }

  /**
   * Says, on a developer machine, which names several `@Injectable` classes without an FQN share:
   * their `inject()` reads are not recorded (`leyyo extract` warns too), so the start cannot check them
   * for a cycle, and a developer who never reads the output of gen would not know (vs-nestjs).
   */
  private _warnShared(byName: ReadonlyMap<string, readonly AnyClass[]>): void {
    for (const [name, classes] of byName) {
      if (classes.length < 2) {
        continue;
      }
      developerWarnings.warn(
        'leyyo.core.di.records.shared',
        `${String(classes.length)} @Injectable classes without an FQN are named ${name}; the start cannot check their inject() reads for a cycle`,
        {
          name,
          count: classes.length,
          hint: 'leyyo extract records the inject() reads of a class without an FQN by its class name; a name two classes share would apply the reads of one to the other, so none are recorded for it, and a cycle among them is found only by the first call that creates them.',
          fix: `Give each ${name} an @Fqn (@Fqn(FQN) with defineNamespace of its folder), then run leyyo extract.`,
        },
      );
    }
  }

  /** Whether the application runs on a developer machine (`IS_LOCAL`). */
  /**
   * Outside `development` and `test` a missing `types.json` fails the start (nvl-1014): a build
   * without `leyyo extract` would start, and a cycle of `inject()` reads, an `@Infer` class or a
   * handler without `@Input` would fail at its first call instead. The records come through the
   * asset source, so a bundle for an edge runtime has them as a server has (`BundledAssetSource`).
   * Not preferred, not forbidden (`prd.12`): `DI_RECORDS_MISSING_REASON` lets it start, logged once.
   * @throws {DeveloperError} `leyyo.core.di.records.missing` without the file and the reason.
   */
  private _checkMissing(): void {
    // The process of a test runner (Vitest and Jest set NODE_ENV=test) starts the library's own
    // classes, which have no types.json of an application, also when a test loads production.
    if (process.env['NODE_ENV'] === 'test' || typeRecords.hasAppFile()) {
      return;
    }
    const environment = deployment.environment;
    const reason = config.isLoaded
      ? config.get(CommonConfig).diRecordsMissingReason?.trim()
      : undefined;
    if (reason === undefined || reason === '') {
      throw new DeveloperError(
        'leyyo.core.di.records.missing',
        `The application has no types.json of leyyo extract and runs in ${environment}`,
        {
          file: 'assets/leyyo/types.json',
          lookedIn: packageAssets.appDir,
          environment,
          hint: 'The start reads which classes each class takes with inject(), the fields of @Infer classes and the signatures of handlers without @Input from the records of leyyo extract; without them a cycle or a missing type fails at the first call instead of the start.',
          fix: "DI_RECORDS_MISSING_REASON='no inject() cycles, every DTO declares its fields' lets it start without the file. Else build with leyyo extract (npm run build runs it) and ship dist/assets/leyyo/types.json with the application.",
        },
      );
    }
    if (!this._isMissingLogged) {
      this._isMissingLogged = true;
      log.warn('the application runs without types.json of leyyo extract', {
        file: 'assets/leyyo/types.json',
        lookedIn: packageAssets.appDir,
        environment,
        reason,
      });
    }
  }

  /** Whether the process runs outside `development` and `test`. */
  private _isDeployed(): boolean {
    const environment = deployment.environment;
    return environment !== 'development' && environment !== 'test';
  }

  private _isLocal(): boolean {
    return config.isLoaded && config.get(CommonConfig).isLocal;
  }
}

const log = logger.named('leyyo.core.InjectRecords');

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
