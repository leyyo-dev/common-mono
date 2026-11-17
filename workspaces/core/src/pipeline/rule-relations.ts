import { DeveloperError } from '../errors/base.error.ts';

/**
 * What a format (or any rule) covers: the rules it already applies (`leyyo.core.PlainText` trims
 * and refuses an empty text: `leyyo.rule.Trim`, `leyyo.rule.NotEmpty`) and, by option, the rule
 * its option stands for (`max` of `PlainText<{ max: 200 }>` is `leyyo.rule.MaxLength` 200).
 */
export interface RuleCover {
  readonly rules?: readonly string[];
  readonly options?: Readonly<Record<string, string>>;
}

/** What a rule covers, with the rules equal to them, as the readers see it. */
export interface CoverOf {
  /** The FQNs of the covered rules and of every rule equal to one of them. */
  readonly rules: ReadonlySet<string>;
  /** The rule each option stands for. */
  readonly options: ReadonlyMap<string, string>;
}

/**
 * The relations between rules, for the warnings on what a field says twice (`@Trim()` on a
 * `PlainText` field): what a rule covers, and which rules are the same. Anyone who writes rules
 * declares them, in the spec of the rule (`covers`, `coveredBy`, `sameAs` of `defineValidator`
 * and `definePipe`) or here, for rules of other packages; `leyyo gen` and `leyyo fill` read them.
 * They never change what runs, so a rule loaded after the start may declare them too.
 */
export interface RuleRelations {
  /**
   * What `rule` covers: `ruleRelations.cover('leyyo.core.PlainText', { rules: ['leyyo.rule.Trim'] })`.
   * Later calls add to earlier ones.
   * @throws {DeveloperError} `leyyo.core.rule-relations.conflict` for an option that stands for
   * two rules.
   */
  cover(rule: string, cover: RuleCover): void;
  /**
   * Declares two rules the same: `ruleRelations.equate('com.acme.IsTrimmed', 'leyyo.rule.Trim')`.
   * What covers one covers the other, and both on one field are said twice.
   */
  equate(rule: string, other: string): void;
  /** What a rule covers, the rules equal to the covered ones included. */
  coverOf(rule: string): CoverOf;
  /** Whether two rules are the same rule (equal FQNs, or declared equal, also through others). */
  isSame(rule: string, other: string): boolean;
}

class RuleRelationsImpl implements RuleRelations {
  private readonly _covers = new Map<string, Set<string>>();
  private readonly _options = new Map<string, Map<string, string>>();
  /** The group of equal rules of each rule. */
  private readonly _groups = new Map<string, Set<string>>();

  cover(rule: string, cover: RuleCover): void {
    const rules = this._covers.get(rule) ?? new Set<string>();
    for (const covered of cover.rules ?? []) {
      rules.add(covered);
    }
    this._covers.set(rule, rules);
    const options = this._options.get(rule) ?? new Map<string, string>();
    for (const [option, covered] of Object.entries(cover.options ?? {})) {
      const known = options.get(option);
      if (known !== undefined && known !== covered) {
        throw new DeveloperError(
          'leyyo.core.rule-relations.conflict',
          `The option ${option} of ${rule} stands for ${known} and ${covered}`,
          {
            rule,
            option,
            rules: [known, covered],
            hint: 'An option of a rule gives the limit of one other rule.',
            fix: `Keep one rule for ${option} of ${rule}.`,
          },
        );
      }
      options.set(option, covered);
    }
    this._options.set(rule, options);
  }

  equate(rule: string, other: string): void {
    const group = new Set([...this._groupOf(rule), ...this._groupOf(other)]);
    for (const member of group) {
      this._groups.set(member, group);
    }
  }

  coverOf(rule: string): CoverOf {
    const rules = new Set<string>();
    const options = new Map<string, string>();
    for (const same of this._groupOf(rule)) {
      for (const covered of this._covers.get(same) ?? []) {
        for (const equal of this._groupOf(covered)) {
          rules.add(equal);
        }
      }
      for (const [option, covered] of this._options.get(same) ?? []) {
        options.set(option, covered);
      }
    }
    return { rules, options };
  }

  isSame(rule: string, other: string): boolean {
    return rule === other || this._groupOf(rule).has(other);
  }

  private _groupOf(rule: string): ReadonlySet<string> {
    return this._groups.get(rule) ?? new Set([rule]);
  }
}

/** The relations between rules: what a rule covers, which rules are the same. */
export const ruleRelations: RuleRelations = new RuleRelationsImpl();
