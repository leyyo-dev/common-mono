import { DeveloperError } from '../errors/base.error.ts';
import { DeveloperWarning } from '../errors/developer-warning.ts';
import { peekFqn } from '../registry/fqn.ts';
import { packageAssets, type AssetFile } from '../registry/package-assets.ts';

/** The layout version of `types.json` this core reads (`TYPES_VERSION` of `leyyo extract`). */
export const TYPE_RECORDS_VERSION = 1;

/** A field of a type record: its type expression, as `@Field` takes it. */
export interface TypeRecordField {
  readonly type: string;
  /** The options of its format type, for the validator the type implies. */
  readonly options?: unknown;
  /** The rules of its tags, in their written order. */
  readonly rules?: readonly { readonly fqn: string; readonly options?: unknown }[];
  /** Set by the server (`ServerSet<T>`): ignored in input, read-only in documents. */
  readonly serverSet?: boolean;
  /** A secret (`Secret<T>`): masked in logs and error params, never sent in answers. */
  readonly secret?: boolean;
  /**
   * Where an HTTP input reads the field instead of the query or the body (`InHeader<T, 'Name'>`,
   * `InCookie<T, 'name'>`): the header or the cookie, by `name` or else by the field's own name.
   */
  readonly source?: { readonly from: 'header' | 'cookie'; readonly name?: string };
  /** `Discriminated<field, map>`: the field and the value of each member's FQN. */
  readonly discriminator?: {
    readonly field: string;
    readonly map: Readonly<Record<string, string>>;
  };
  /** `DiscriminatedKeys<map>`: the FQN of the member of each key. */
  readonly discriminatorKeys?: Readonly<Record<string, string>>;
}

/** The record `leyyo extract` writes for one type: its fields, type parameters and parents. */
export interface TypeRecord {
  readonly params?: readonly string[];
  readonly extends?: readonly string[];
  /** A type alias of a union: its type expression; such a record has no fields. */
  readonly alias?: string;
  /** The field whose literal tells the members of a union apart (`kind`); older files only. */
  readonly discriminant?: string;
  /** `type X = Discriminated<field, map>`: the field and the FQN of each value's member. */
  readonly discriminator?: {
    readonly field: string;
    readonly map: Readonly<Record<string, string>>;
  };
  /** `type X = DiscriminatedKeys<map>`: the FQN of each key's member. */
  readonly discriminatorKeys?: Readonly<Record<string, string>>;
  readonly fields?: Readonly<Record<string, TypeRecordField>>;
  /** What it does with undeclared input fields (`leyyo.Strict`, `leyyo.AllowExtraProperties`). */
  readonly extra?: 'strip' | 'allow' | 'reject';
  /** Class-level rules on the whole value (a marker interface: `leyyo.RequiresAny<[...]>`). */
  readonly rules?: readonly { readonly fqn: string; readonly options?: unknown }[];
}

/**
 * The type records of the packages and of the application (`assets/leyyo/types.json`, written by
 * `leyyo extract`), keyed by FQN. Nothing is read at startup: the files are read once, at the first
 * lookup (or `warmUp`), the application's last, so its records win. An application's merged file
 * (`merged: true`) is the only one read then, the same in development, tests, servers and bundles.
 * Without one (a library's tests), a types-only package that never registers is found from the
 * package that refers to it (its `packages` map), as Node.js finds a dependency.
 */
export interface TypeRecords {
  /** The record of a type, or `undefined` when no file has one. */
  find(fqn: string): TypeRecord | undefined;
  /**
   * The record of a type for `where` (a class name), for the classes that need one (`@Infer`).
   * @throws {DeveloperError} `leyyo.core.types.no-record` when there is none.
   */
  get(fqn: string, where: string): TypeRecord;
  /** The signature of a handler by `{class FQN}.{method}`, for one without `@Input` / `@Output`. */
  handler(key: string): HandlerSignature | undefined;
  /**
   * The recorded signature of the method `member` of `cls`: the record of the class itself, else
   * of the nearest parent class that has one. `leyyo extract` records a method under the class that
   * writes its endpoint decorator, so a controller or a remote that extends an `@HttpApi`
   * contract finds the signature of the contract's method. A class without an FQN is skipped.
   */
  signatureOf(cls: object, member: string): HandlerSignature | undefined;
  /**
   * The classes `cls` reads with `inject()` while it is constructed (its field initializers and
   * its constructor), as `leyyo extract` read them (common-1714): FQNs, or `#` and the class name for a
   * class without an FQN (common-1778). A class without an FQN is looked up by `#` and its name;
   * empty without such reads. The start finds a cycle of them without constructing.
   */
  injectsOf(cls: object): readonly string[];
  /**
   * Where `leyyo extract` found the `inject()` of `target` in the class `owner`
   * (`src/orders.service.ts:7`, a package's with its name in front), by the ids `injectsOf` gives; `undefined` when not
   * recorded.
   */
  injectSiteOf(owner: object, target: object): string | undefined;
  /**
   * Whether a `types.json` of the application was found (in `assets/leyyo` next to its main
   * script); reads the files when they were not read yet.
   */
  hasAppFile(): boolean;
  /** Reads the files now instead of at the first lookup. */
  warmUp(): void;
  /**
   * The records read so far, by FQN, without reading the files: `undefined` when nothing asked
   * for one yet. The start checks their rules (`checkRecordRules`) without forcing the read.
   */
  peek(): ReadonlyMap<string, TypeRecord> | undefined;
  /**
   * Calls `listener` with the error of a missing record, once per FQN in a run (the developer's
   * to-dos of `@leyyo/core` write it to `.TODO.md`); `get` throws it all the same. A later call
   * replaces the listener.
   */
  onMissing(listener: (error: DeveloperError) => void): void;
  /**
   * Calls `listener` with the developer warnings found while reading the files
   * (`leyyo.core.types.major.differs`); `developerWarnings` of `@leyyo/core` registers itself here
   * when it loads, so this module never imports the log (an import cycle). A warning found before a
   * listener is registered waits and is handed to the first one. A later call replaces the
   * listener.
   */
  onWarning(listener: (warning: DeveloperWarning) => void): void;
  /** Only for tests: forgets what was read, so the files are read again. */
  $testReset(): void;
}

/** The signature of a handler `leyyo extract` read: the type expressions of its input and output. */
export interface HandlerSignature {
  readonly input?: string;
  readonly output?: string;
}

/** The parsed content of one `types.json`. */
interface TypesFile {
  readonly version?: unknown;
  readonly package?: { readonly name?: unknown };
  /** The package of each FQN scope the records refer to: `{ 'velo.orders': '@acme/orders-types' }`. */
  readonly packages?: Readonly<Record<string, string>>;
  /** The version of each of those packages when the file was written. */
  readonly versions?: Readonly<Record<string, string>>;
  /** The file of an application with every record it reaches: the only file read then. */
  readonly merged?: unknown;
  readonly types?: Readonly<Record<string, TypeRecord>>;
  readonly handlers?: Readonly<Record<string, HandlerSignature>>;
  /** The classes each class reads with `inject()` while constructed, by class FQN (`#Name`). */
  readonly injects?: Readonly<Record<string, readonly string[]>>;
  /** Where each of those reads is, by the owner and the target of `injects`. */
  readonly injectSites?: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
}

/**
 * The id of a class in `injects` of `types.json`: its FQN, or `#` and its name without one (as
 * `leyyo extract` writes an `@Injectable()` alone); `undefined` for an anonymous class.
 */
export function injectIdOf(cls: object): string | undefined {
  const fqn = peekFqn(cls);
  if (fqn !== undefined) {
    return fqn;
  }
  const name = typeof cls === 'function' ? cls.name : '';
  return name === '' ? undefined : `#${name}`;
}

class TypeRecordsImpl implements TypeRecords {
  private _records: Map<string, TypeRecord> | undefined;
  private _handlers = new Map<string, HandlerSignature>();
  private _injects = new Map<string, readonly string[]>();
  private _injectSites = new Map<string, ReadonlyMap<string, string>>();
  private _hasAppFile = false;
  /** The FQNs whose missing record was reported in this run. */
  private _missing = new Set<string>();
  private _onMissing: ((error: DeveloperError) => void) | undefined;

  private _onWarning: ((warning: DeveloperWarning) => void) | undefined;
  /** Warnings found before a listener was registered. */
  private _pendingWarnings: DeveloperWarning[] = [];

  onMissing(listener: (error: DeveloperError) => void): void {
    this._onMissing = listener;
  }

  onWarning(listener: (warning: DeveloperWarning) => void): void {
    this._onWarning = listener;
    const pending = this._pendingWarnings;
    this._pendingWarnings = [];
    for (const warning of pending) {
      listener(warning);
    }
  }

  handler(key: string): HandlerSignature | undefined {
    this._load();
    return this._handlers.get(key);
  }

  signatureOf(cls: object, member: string): HandlerSignature | undefined {
    for (
      let target: object | null = cls;
      target !== null && target !== Function.prototype;
      target = Object.getPrototypeOf(target) as object | null
    ) {
      const fqn = peekFqn(target);
      const signature = fqn === undefined ? undefined : this.handler(`${fqn}.${member}`);
      if (signature !== undefined) {
        return signature;
      }
    }
    return undefined;
  }

  injectsOf(cls: object): readonly string[] {
    const id = injectIdOf(cls);
    if (id === undefined) {
      return [];
    }
    this._load();
    return this._injects.get(id) ?? [];
  }

  injectSiteOf(owner: object, target: object): string | undefined {
    const ownerId = injectIdOf(owner);
    const targetId = injectIdOf(target);
    if (ownerId === undefined || targetId === undefined) {
      return undefined;
    }
    this._load();
    return this._injectSites.get(ownerId)?.get(targetId);
  }

  hasAppFile(): boolean {
    this._load();
    return this._hasAppFile;
  }

  find(fqn: string): TypeRecord | undefined {
    return this._load().get(fqn);
  }

  get(fqn: string, where: string): TypeRecord {
    const record = this.find(fqn);
    if (record === undefined) {
      const error = new DeveloperError(
        'leyyo.core.types.no-record',
        `${where} has no type record`,
        {
          type: fqn,
          class: where,
          hint: 'An @Infer class takes the types of its fields from assets/leyyo/types.json of its package, which leyyo extract writes; the file has no record of this class.',
          fix: 'Run leyyo extract in the package of the class and ship src/assets/leyyo/types.json with it (npm run build copies it).',
        },
      );
      // On a developer machine it goes to .TODO.md once per run; the call fails all the same, as
      // a class without its record has no known fields (the user, 2026-11-18).
      if (!this._missing.has(fqn)) {
        this._missing.add(fqn);
        this._onMissing?.(error);
      }
      throw error;
    }
    return record;
  }

  warmUp(): void {
    this._load();
  }

  peek(): ReadonlyMap<string, TypeRecord> | undefined {
    return this._records;
  }

  $testReset(): void {
    this._records = undefined;
    this._handlers = new Map();
    this._injects = new Map();
    this._injectSites = new Map();
    this._hasAppFile = false;
    this._missing = new Set();
    this._pendingWarnings = [];
  }

  /** Reads every `types.json` once; a later layer (the application) wins over a package. */
  private _load(): ReadonlyMap<string, TypeRecord> {
    if (this._records === undefined) {
      const records = new Map<string, TypeRecord>();
      const files = packageAssets.read('leyyo', 'types.json');
      // An application's merged file holds what it needs, so a bundle needs no other file.
      const merged = files.find(
        (f) => f.origin === 'app' && (f.value as TypesFile).merged === true,
      );
      this._hasAppFile = files.some((f) => f.origin === 'app');
      const queue = [...(merged === undefined ? files : [merged])];
      const seen = new Set(queue.map((f) => f.origin));
      const referredFiles = new Set<AssetFile>();
      for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
        const content = file.value as TypesFile;
        if (merged === undefined) {
          // A types-only package never registers: it is found from the package that refers to it.
          for (const referred of this._referred(file, content, seen)) {
            seen.add(referred.origin);
            referredFiles.add(referred);
            queue.push(referred);
          }
        }
        const owner = content.package?.name;
        if (file.origin !== 'app' && typeof owner === 'string' && owner !== file.origin) {
          throw new DeveloperError(
            'leyyo.core.types.other-package',
            `The types.json of ${file.origin} is of ${owner}`,
            {
              file: file.path,
              package: file.origin,
              owner,
              hint: 'Each package ships the records leyyo extract wrote for it; this file was copied from another package.',
              fix: `Run leyyo extract in ${file.origin} and build it again.`,
            },
          );
        }
        if (content.version !== TYPE_RECORDS_VERSION) {
          throw new DeveloperError(
            'leyyo.core.types.version',
            `${file.origin} has a types.json of another layout`,
            {
              file: file.path,
              version: content.version,
              expected: TYPE_RECORDS_VERSION,
              hint: 'The layout of types.json changes with leyyo extract and @leyyo/core together; this file was written by another version.',
              fix: `Run the leyyo extract of the version that matches @leyyo/core in ${file.origin}, or update the package.`,
            },
          );
        }
        // A referred file is read after the layers, so it never replaces their records.
        const isReferred = referredFiles.has(file);
        for (const [fqn, record] of Object.entries(content.types ?? {})) {
          if (!isReferred || !records.has(fqn)) {
            records.set(fqn, record);
          }
        }
        for (const [key, signature] of Object.entries(content.handlers ?? {})) {
          if (!isReferred || !this._handlers.has(key)) {
            this._handlers.set(key, signature);
          }
        }
        for (const [key, deps] of Object.entries(content.injects ?? {})) {
          if (Array.isArray(deps) && (!isReferred || !this._injects.has(key))) {
            this._injects.set(
              key,
              deps.filter((d): d is string => typeof d === 'string'),
            );
          }
        }
        for (const [key, sites] of Object.entries(content.injectSites ?? {})) {
          if (
            typeof sites === 'object' &&
            (sites as unknown) !== null &&
            (!isReferred || !this._injectSites.has(key))
          ) {
            this._injectSites.set(
              key,
              new Map(
                Object.entries(sites).filter(
                  (e): e is [string, string] => typeof e[1] === 'string',
                ),
              ),
            );
          }
        }
      }
      this._records = records;
    }
    return this._records;
  }

  /**
   * The files of the packages `content` refers to (its `packages` map) that did not register,
   * found by the asset source as installed for the referring file (on Node.js: Node.js's lookup,
   * `node_modules/<package>` in its folder or one above). A package of another major version than
   * the one the file was written against is a warning: its records may differ from what the
   * referring package expects.
   */
  private _referred(file: AssetFile, content: TypesFile, seen: ReadonlySet<string>): AssetFile[] {
    const out: AssetFile[] = [];
    const source = packageAssets.source;
    for (const name of new Set(Object.values(content.packages ?? {}))) {
      if (seen.has(name)) {
        continue;
      }
      const found = source.installed(name, file.path);
      if (found === undefined) {
        continue;
      }
      const installed = found.version;
      const expected = content.versions?.[name];
      if (
        installed !== undefined &&
        expected !== undefined &&
        installed.split('.')[0] !== expected.split('.')[0]
      ) {
        const major = expected.split('.')[0] ?? '';
        this._warn(
          new DeveloperWarning(
            'leyyo.core.types.major.differs',
            `${file.origin} was written against ${name} ${expected}, but ${installed} is installed`,
            {
              package: name,
              installed,
              expected,
              referredBy: file.origin,
              // The file that refers to the package; the lookup that read it is anywhere.
              where: file.path,
              hint: 'The records of a types package may change with its major version, so the fields read from it may not be the ones the referring package was generated against.',
              fix: `Install a ${major}.x version of ${name}, or run leyyo extract in ${file.origin} against the installed one.`,
            },
          ),
        );
      }
      for (const folder of ['dist', 'src']) {
        const path = source.join(found.location, folder, 'assets', 'leyyo', 'types.json');
        const text = source.readText(path);
        if (text !== undefined) {
          out.push({ origin: name, name: 'types.json', path, value: JSON.parse(text) });
          break;
        }
      }
    }
    return out;
  }

  /** Hands a warning to the listener, or keeps it until one is registered. */
  private _warn(warning: DeveloperWarning): void {
    if (this._onWarning === undefined) {
      this._pendingWarnings.push(warning);
    } else {
      this._onWarning(warning);
    }
  }
}

/** The type records of the process: `typeRecords.find('velo.OrderDto')`. */
export const typeRecords: TypeRecords = new TypeRecordsImpl();
