import { DeveloperError } from '../errors/base.error.ts';
import { DeveloperWarning } from '../errors/developer-warning.ts';
import { builtin } from '../registry/builtins.ts';
import { registry, type AnyClass } from '../registry/registry.ts';

/** The options of one `@Suppress`. */
export interface SuppressOptions {
  /** The key of the `DeveloperWarning` it silences, e.g. `leyyo.core.override.empty`. */
  readonly key: string;
  /** Why the warning does not apply here; logged at `debug` instead of the warning. */
  readonly reason: string;
}

/** What a developer warning is about: a class, and a member of it when there is one. */
export interface WarningTarget {
  readonly cls: AnyClass;
  readonly member?: string;
}

/** The keys suppressed on each target of a class, kept on its decorator metadata. */
const KEYS = Symbol.for('leyyo.core.suppress.keys');

const suppressDef = builtin('leyyo.core.Suppress', () =>
  registry.define<SuppressOptions, 'class' | 'method'>({
    fqn: 'leyyo.core.Suppress',
    targets: ['class', 'method'],
    repeat: 'multiple',
    inherit: 'inherit',
    tags: ['suppress'],
    validate(options) {
      if (!DeveloperWarning.isKey(options.key)) {
        throw new DeveloperError(
          'leyyo.core.suppress.invalid-key',
          `@Suppress takes the dot-case key of a developer warning: ${options.key}`,
          {
            key: options.key,
            hint: 'Only developer warnings can be silenced; their keys are lowercase words joined by dots, while developer errors have kebab keys and always stop the code.',
            fix: "Copy the key of the warning from the log, e.g. @Suppress('leyyo.core.override.empty', 'reason').",
          },
        );
      }
      if (options.reason.trim() === '') {
        throw new DeveloperError(
          'leyyo.core.suppress.no-reason',
          `@Suppress('${options.key}') needs a reason`,
          {
            key: options.key,
            hint: 'A silenced warning is logged at debug with its reason, so a reader knows why it does not apply here.',
            fix: `Say why the warning does not apply: @Suppress('${options.key}', 'the reason').`,
          },
        );
      }
    },
    onDecorate(options, context) {
      const md = context.metadata as Record<PropertyKey, unknown>;
      if (!Object.hasOwn(md, KEYS)) {
        md[KEYS] = new Set<string>();
      }
      const keys = md[KEYS] as Set<string>;
      const member = context.kind === 'class' ? undefined : String(context.name);
      const id = `${member ?? ''}\u0000${options.key}`;
      if (keys.has(id)) {
        const target = member ?? 'the class';
        throw new DeveloperError(
          'leyyo.core.suppress.repeated',
          `@Suppress('${options.key}') is written twice on ${target}`,
          {
            key: options.key,
            member: target,
            hint: 'One @Suppress per warning key and target is enough; a second one would only repeat or contradict the reason.',
            fix: `Keep one @Suppress('${options.key}', reason) on ${target}.`,
          },
        );
      }
      keys.add(id);
    },
  }),
);

/**
 * Silences a `DeveloperWarning` on a class or a method, with a reason:
 * `@Suppress('leyyo.core.override.empty', 'kept for the next major')`. `developerWarnings` reads
 * it from the decorator metadata before logging a warning about the class (or the member) and logs
 * it at `debug` with the reason instead. A class suppression covers its members; a subclass
 * inherits it. Several `@Suppress` with different keys may stand on one target.
 * @throws {DeveloperError} `leyyo.core.suppress.invalid-key` for a key that is not the dot-case key
 * of a warning, `leyyo.core.suppress.no-reason` for an empty reason, `leyyo.core.suppress.repeated`
 * for the same key twice on one target; when the class is defined.
 */
export const Suppress = suppressDef.factory((key: string, reason: string) =>
  suppressDef.decorate({ key, reason }),
);

/** Reads the `@Suppress` decorators of a class. */
export interface Suppressions {
  /** The reason a warning with `key` about `target` is silenced; `undefined` when it is not. */
  reasonOf(key: string, target: WarningTarget): string | undefined;
}

class SuppressionsImpl implements Suppressions {
  reasonOf(key: string, target: WarningTarget): string | undefined {
    const found = registry
      .decoratorsOf(target.cls, { def: suppressDef })
      .find(
        (e) =>
          (e.member === undefined || e.member === target.member) &&
          (e.options as SuppressOptions).key === key,
      );
    return (found?.options as SuppressOptions | undefined)?.reason;
  }
}

/** Reads the `@Suppress` decorators of a class. */
export const suppressions: Suppressions = new SuppressionsImpl();
