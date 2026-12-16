import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { logger } from '../log/logger.ts';
import { Deprecated } from './deprecated.ts';
import { peekFqn } from './fqn.ts';
import { namespaceTool } from './namespace-tool.ts';
import { packageAssets } from './package-assets.ts';
import { registry as globalRegistry, type Registry } from './registry.ts';

/** The kinds of `ManifestDeprecation` that name a member of a class (`<class>.<member>`). */
const MEMBER_KINDS: ReadonlySet<string> = new Set([
  'method',
  'getter',
  'setter',
  'accessor',
  'field',
]);

const log = logger.named('leyyo.core.MemberOnlyReport');

/**
 * What the records of `leyyo gen` know of the classes whose only decorators are on members and
 * the start does not (common-1728). Such a class is linked to the registry by its first instance;
 * one not made by the start is unknown to `registry.classesBy` and to the checks built on it. The
 * only records that name such members are the `deprecations` of the packages' manifests
 * (`dist/leyyo.manifest.json`, a member `@Deprecated`): the type records (`types.json`) keep the
 * `@Infer` classes and the interfaces, which a class decorator links anyway, and no record keeps a
 * class without an FQN in a form the start could import. So the start only reports them, it never
 * links them.
 */
export interface MemberOnlyReport {
  /**
   * The classes a manifest names with a member `@Deprecated` that `source` does not know: FQNs,
   * or class names for a class without one, sorted, each once. Empty without manifests.
   */
  unlinked(source?: Registry): readonly string[];
  /**
   * Writes the classes of `unlinked` as one `debug` line (`member-only classes not known at
   * start`, with `count` and `classes`); nothing when there are none or `debug` is off for the
   * logger `leyyo.core.MemberOnlyReport`, and then no manifest is read. The lifecycle calls it
   * once the start's checks passed. Never throws: a manifest it cannot read is skipped.
   */
  log(source?: Registry): void;
}

class MemberOnlyReportImpl implements MemberOnlyReport {
  unlinked(source: Registry = globalRegistry): readonly string[] {
    const recorded = this._recordedMembers();
    if (recorded.size === 0) {
      return [];
    }
    const known = new Set<string>();
    const def = globalRegistry.get(Deprecated);
    for (const cls of source.classesBy(def)) {
      const name = peekFqn(cls) ?? cls.name;
      for (const entry of source.decoratorsOf(cls, { def })) {
        if (entry.member !== undefined) {
          known.add(`${name}.${entry.member}`);
        }
      }
    }
    const owners = new Set<string>();
    for (const member of recorded) {
      if (!known.has(member)) {
        owners.add(member.slice(0, member.lastIndexOf('.')));
      }
    }
    return [...owners].sort();
  }

  log(source: Registry = globalRegistry): void {
    if (!log.isEnabled('debug')) {
      return;
    }
    let classes: readonly string[];
    try {
      classes = this.unlinked(source);
    } catch {
      // A diagnostic line never fails the start.
      return;
    }
    if (classes.length > 0) {
      log.debug('member-only classes not known at start', { count: classes.length, classes });
    }
  }

  /** The members of every manifest's `deprecations` marked by `@Deprecated` (`<class>.<member>`). */
  private _recordedMembers(): Set<string> {
    const members = new Set<string>();
    const roots = new Set<string>();
    for (const folder of packageAssets.folders()) {
      const root = namespaceTool.packageOf(folder.dir)?.root;
      if (root !== undefined) {
        roots.add(root);
      }
    }
    for (const root of roots) {
      for (const item of this._deprecationsOf(root)) {
        members.add(item);
      }
    }
    return members;
  }

  /** The members `@Deprecated` marks in the manifest of the package at `root`. */
  private _deprecationsOf(root: string): readonly string[] {
    const file = join(root, 'dist', 'leyyo.manifest.json');
    if (!existsSync(file)) {
      return [];
    }
    let manifest: unknown;
    try {
      manifest = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      // A manifest being written or broken names nothing; the build checks it again.
      return [];
    }
    const list = (manifest as { deprecations?: unknown } | null)?.deprecations;
    if (!Array.isArray(list)) {
      return [];
    }
    const out: string[] = [];
    for (const item of list as unknown[]) {
      const d = item as { fqn?: unknown; kind?: unknown; isDecorated?: unknown } | null;
      if (
        typeof d?.fqn === 'string' &&
        typeof d.kind === 'string' &&
        MEMBER_KINDS.has(d.kind) &&
        d.isDecorated === true &&
        d.fqn.includes('.')
      ) {
        out.push(d.fqn);
      }
    }
    return out;
  }
}

/** The report of the member-only classes the start never linked (common-1728). */
export const memberOnlyReport: MemberOnlyReport = new MemberOnlyReportImpl();
