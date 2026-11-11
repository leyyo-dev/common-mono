import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { hostOf } from '../handler/endpoint.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import { classSource } from '../registry/class-source.ts';
import { registry, type AnyClass } from '../registry/registry.ts';
import { stereotypes } from '../registry/stereotype.ts';

/** The most endpoints of a class that holds them (a controller, a listener, a resolver...). */
const MAX_ENDPOINTS = 10;
/** The most public methods of a service. */
const MAX_METHODS = 10;
/** The scopes of a `claude-ignore` marker that cover the size rules (the leyyo `sty.3`). */
const SCOPES = new Set(['style', 'sty', 'sty.3', 'sty.3.1', 'sty.3.2']);
/** How far above a class its decorators and the marker may start. */
const LOOK_BACK = 40;

/** Where a class is and whether a `claude-ignore` marker excuses it. */
interface ClassPlace {
  readonly where: string;
  readonly isIgnored: boolean;
}

/**
 * The size recommendations of the leyyo `sty.3` at startup, warned, never failed: at most 10
 * endpoints in a class that holds them, at most 10 public methods in a service. Only the
 * application's own classes are checked; a class with `// claude-ignore sty.3 -- reason` above it
 * (or above its decorators) is left out. `leyyo doctor` runs the same checks on the sources.
 */
export interface SizeCheck {
  /** Warns (`developerWarnings`) for every class of the application that is too large. */
  run(): void;
}

class SizeCheckImpl implements SizeCheck {
  run(): void {
    for (const entry of stereotypes.list()) {
      const cls = entry.target;
      if (typeof cls !== 'function') {
        continue;
      }
      const target = cls as AnyClass;
      if (hostOf(target) !== undefined) {
        this._check(target, 'endpoints', this._endpointsOf(target), MAX_ENDPOINTS);
      } else if (entry.kind === 'service') {
        this._check(target, 'methods', this._methodsOf(target), MAX_METHODS);
      }
    }
  }

  private _check(cls: AnyClass, kind: 'endpoints' | 'methods', count: number, max: number): void {
    if (count <= max) {
      return;
    }
    const found = classSource.whereOf(cls);
    if (found === undefined) {
      return;
    }
    const place = this._place(found, cls.name);
    if (place.isIgnored) {
      return;
    }
    const isEndpoints = kind === 'endpoints';
    developerWarnings.warn(
      `leyyo.core.size.${kind}`,
      `${cls.name} has ${String(count)} ${isEndpoints ? 'endpoints' : 'public methods'}, more than ${String(max)}`,
      {
        class: cls.name,
        count,
        max,
        where: place.where,
        hint: isEndpoints
          ? 'A class with few endpoints stays easy to read, test and secure (leyyo sty.3.1).'
          : 'Small services each have their own named logger, so a level set from the hub opens only what is needed (leyyo sty.3.2).',
        fix: isEndpoints
          ? `Move some endpoints of ${cls.name} into a child class, e.g. a child controller; or mark the class with // claude-ignore sty.3 -- <reason>.`
          : `Split ${cls.name} into smaller classes, each with its own logger; or mark the class with // claude-ignore sty.3 -- <reason>.`,
      },
    );
  }

  /** The methods of the class that carry an endpoint decorator. */
  private _endpointsOf(cls: AnyClass): number {
    const members = registry
      .decoratorsOf(cls)
      .filter((e) => e.def.category === 'endpoint' && e.member !== undefined)
      .map((e) => e.member);
    return new Set(members).size;
  }

  /** The public methods the class itself declares: not `_x`, not `$x`, no accessors. */
  private _methodsOf(cls: AnyClass): number {
    const proto = cls.prototype as object;
    return Object.getOwnPropertyNames(proto).filter((name) => {
      if (name === 'constructor' || name.startsWith('_') || name.startsWith('$')) {
        return false;
      }
      const descriptor = Object.getOwnPropertyDescriptor(proto, name);
      return typeof descriptor?.value === 'function';
    }).length;
  }

  /**
   * The line of `class Name` in the file of `found` (`file:line`), and whether a `claude-ignore`
   * marker covers it: one above the class or its decorators, a region around it or the file.
   * Without a readable file the place stays as found and nothing is ignored.
   */
  private _place(found: string, name: string): ClassPlace {
    const at = found.lastIndexOf(':');
    const file = at < 0 ? found : found.slice(0, at);
    let lines: string[];
    try {
      lines = readFileSync(resolve(process.cwd(), file), 'utf8').split('\n');
    } catch {
      return { where: found, isIgnored: false };
    }
    const declaration = new RegExp(`\\bclass\\s+${name}\\b`);
    const index = lines.findIndex((l) => declaration.test(l));
    if (index < 0) {
      return { where: found, isIgnored: false };
    }
    return { where: `${file}:${String(index + 1)}`, isIgnored: this._isIgnored(lines, index) };
  }

  private _isIgnored(lines: readonly string[], index: number): boolean {
    let isInRegion = false;
    for (const [at, line] of lines.entries()) {
      const marker = /claude-ignore(-file|-start|-end)?\b([^\n]*)/.exec(line);
      if (marker === null) {
        continue;
      }
      const [, form, rest = ''] = marker;
      if (form === '-end') {
        if (at < index) {
          isInRegion = false;
        }
        continue;
      }
      if (!this._covers(rest)) {
        continue;
      }
      if (form === '-file') {
        return true;
      }
      if (form === '-start' && at < index) {
        isInRegion = true;
      }
      // A line marker above the class, with only decorators and comments in between.
      if (form === undefined && at < index && index - at <= LOOK_BACK) {
        const between = lines.slice(at + 1, index);
        if (between.every((l) => l.trim() !== '')) {
          return true;
        }
      }
    }
    return isInRegion;
  }

  /** Whether the scope list of a marker (`naming, sty.3 -- reason`) covers the size rules. */
  private _covers(rest: string): boolean {
    const scopes = (rest.split('--')[0] ?? '')
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter((s) => s !== '' && s !== '-->');
    return scopes.length === 0 || scopes.some((s) => SCOPES.has(s));
  }
}

/** The size recommendations of the leyyo `sty.3`, checked at startup. */
export const sizeCheck: SizeCheck = new SizeCheckImpl();
