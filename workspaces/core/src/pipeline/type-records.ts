import { DeveloperError } from '../errors/base.error.ts';
import { packageAssets } from '../registry/package-assets.ts';

/** The layout version of `types.json` this core reads (`TYPES_VERSION` of `leyyo gen`). */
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
  /** A secret (`Secret<T>`): masked in logs and answers. */
  readonly secret?: boolean;
}

/** The record `leyyo gen` writes for one type: its fields, type parameters and parents. */
export interface TypeRecord {
  readonly params?: readonly string[];
  readonly extends?: readonly string[];
  /** A type alias of a union: its type expression; such a record has no fields. */
  readonly alias?: string;
  /** The field whose literal tells the members of a union apart (`kind`). */
  readonly discriminant?: string;
  readonly fields?: Readonly<Record<string, TypeRecordField>>;
  /** What it does with undeclared input fields (`leyyo.Strict`, `leyyo.AllowExtraProperties`). */
  readonly extra?: 'strip' | 'allow' | 'reject';
  /** Class-level rules on the whole value (a marker interface: `leyyo.RequiresAny<[...]>`). */
  readonly rules?: readonly { readonly fqn: string; readonly options?: unknown }[];
}

/**
 * The type records of the packages and of the application (`assets/leyyo/types.json`, written by
 * `leyyo gen`), keyed by FQN. Nothing is read at startup: the files are read once, at the first
 * lookup (or `warmUp`), the application's last, so its records win. An application's merged file
 * (`merged: true`) is the only one read then, the same in development, tests, servers and bundles.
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
  /** Reads the files now instead of at the first lookup. */
  warmUp(): void;
  /** Only for tests: forgets what was read, so the files are read again. */
  $testReset(): void;
}

/** The signature of a handler `leyyo gen` read: the type expressions of its input and output. */
export interface HandlerSignature {
  readonly input?: string;
  readonly output?: string;
}

/** The parsed content of one `types.json`. */
interface TypesFile {
  readonly version?: unknown;
  readonly package?: { readonly name?: unknown };
  /** The file of an application with every record it reaches: the only file read then. */
  readonly merged?: unknown;
  readonly types?: Readonly<Record<string, TypeRecord>>;
  readonly handlers?: Readonly<Record<string, HandlerSignature>>;
}

class TypeRecordsImpl implements TypeRecords {
  private _records: Map<string, TypeRecord> | undefined;
  private _handlers = new Map<string, HandlerSignature>();

  handler(key: string): HandlerSignature | undefined {
    this._load();
    return this._handlers.get(key);
  }

  find(fqn: string): TypeRecord | undefined {
    return this._load().get(fqn);
  }

  get(fqn: string, where: string): TypeRecord {
    const record = this.find(fqn);
    if (record === undefined) {
      throw new DeveloperError('leyyo.core.types.no-record', `${where} has no type record`, {
        type: fqn,
        class: where,
        hint: 'An @Infer class takes the types of its fields from assets/leyyo/types.json of its package, which leyyo gen writes; the file has no record of this class.',
        fix: 'Run leyyo gen in the package of the class and ship src/assets/leyyo/types.json with it (npm run build copies it).',
      });
    }
    return record;
  }

  warmUp(): void {
    this._load();
  }

  $testReset(): void {
    this._records = undefined;
    this._handlers = new Map();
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
      for (const file of merged === undefined ? files : [merged]) {
        const content = file.value as TypesFile;
        const owner = content.package?.name;
        if (file.origin !== 'app' && typeof owner === 'string' && owner !== file.origin) {
          throw new DeveloperError(
            'leyyo.core.types.other-package',
            `The types.json of ${file.origin} is of ${owner}`,
            {
              file: file.path,
              package: file.origin,
              owner,
              hint: 'Each package ships the records leyyo gen wrote for it; this file was copied from another package.',
              fix: `Run leyyo gen in ${file.origin} and build it again.`,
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
              hint: 'The layout of types.json changes with leyyo gen and @leyyo/core together; this file was written by another version.',
              fix: `Run the leyyo gen of the version that matches @leyyo/core in ${file.origin}, or update the package.`,
            },
          );
        }
        for (const [fqn, record] of Object.entries(content.types ?? {})) {
          records.set(fqn, record);
        }
        for (const [key, signature] of Object.entries(content.handlers ?? {})) {
          this._handlers.set(key, signature);
        }
      }
      this._records = records;
    }
    return this._records;
  }
}

/** The type records of the process: `typeRecords.find('com.acme.OrderDto')`. */
export const typeRecords: TypeRecords = new TypeRecordsImpl();
