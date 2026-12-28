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
 * What the records of `leyyo extract` know of the classes whose only decorators are on members and
 * the registry does not (common-1728). Such a class is linked to the registry by its first
 * instance; one never made is unknown to `registry.classesBy` and to the checks built on it. The
 * only records that name such members are the `deprecations` of the packages' manifests
 * (`dist/leyyo.manifest.json`, a member `@Deprecated`): the type records (`types.json`) keep the
 * `@Infer` classes and the interfaces, which a class decorator links anyway, and no record keeps a
 * class without an FQN in a form that could be imported. So the report only names them, it never
 * links them.
 *
 * Nothing calls it on its own (2026-12-23): the start reads no manifest and writes no line for it.
 * The application asks for it, e.g. in a hook of its start.
 */
export interface MemberOnlyReport {
  /**
   * The classes a manifest names with a member `@Deprecated` that `source` does not know: FQNs,
   * or class names for a class without one, sorted, each once. Empty without manifests. A
   * manifest it cannot read is skipped.
   */
  unlinked(source?: Registry): readonly string[];
  /**
   * Writes the classes of `unlinked` as one `info` line of the logger
   * `leyyo.core.MemberOnlyReport` (`member-only classes not linked`, with `count` and `classes`);
   * nothing when there are none. Only the application calls it.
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
    const classes = this.unlinked(source);
    if (classes.length > 0) {
      log.info('member-only classes not linked', { count: classes.length, classes });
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

/** The report of the member-only classes never linked, written when the application asks (common-1728). */
export const memberOnlyReport: MemberOnlyReport = new MemberOnlyReportImpl();
