import {
  BaseError,
  callLanguage,
  DeveloperError,
  formatErrorText,
  languagePolicy,
  logger,
  packageAssets,
  type ErrorI18nSource,
  testResets,
} from '@leyyo/core';

/**
 * Texts of one language: `{ "<root>": { "<key>": "<text>" } }`, e.g. by FQN and value. Below a
 * root, objects group keys: `{ "<entity FQN>": { "property": { "title": "Title" } } }` is the key
 * `property.title`.
 */
export type I18nEntries = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

/** An asynchronous source of texts (a text server), loaded by `i18n.loadRemote`. */
export interface RemoteI18nSource {
  /** Shown in errors and logs. */
  readonly name: string;
  /** The texts, by language. */
  load(): Promise<Readonly<Record<string, I18nEntries>>>;
  /**
   * Calls `changed` whenever the source's texts change (a text server told of a change), so the
   * texts load the remote sources again; returns a function that stops it. A source without it is
   * loaded only by `i18n.loadRemote()`.
   */
  watch?(changed: () => void): () => void;
}

/** How a text is found and filled. */
export interface I18nOptions {
  /** The language or locale; the locale of the running call (`callLanguage.locale`) by default. */
  readonly language?: string;
  /**
   * Values of the `{{name}}` placeholders. A number in `count` picks the plural form of the text:
   * `key#one`, `key#few`, ... by `Intl.PluralRules` of the language, else `key#other`, else `key`.
   */
  readonly params?: Readonly<Record<string, unknown>>;
}

/** Who changes texts while running, and why. */
export interface I18nChangeOptions {
  /** Who made the change, e.g. a user or a system. */
  readonly actor: string;
  readonly reason?: string;
}

/**
 * The texts of the process (the leyyo `txt` rule): the `assets/i18n/{language}.json` files of every
 * package, then of the application, then text servers, then OTA; a later layer wins. A file holds
 * one root key per literal or enum FQN (a text per value), per `<package FQN>.error` (a text per
 * error class) and per entity FQN. Any key may have variations (`title#hint`); a missing variation
 * is missing, never the plain text.
 */
export interface I18n {
  /** The languages that have texts, sorted. */
  readonly languages: readonly string[];
  /**
   * The text of `key` under `root`, filled with `params`: in the first language of the fallback
   * chain that has it (by default the language, then its base language: `tr-TR` → `tr`);
   * `undefined` when none has it. Loads the files on first use.
   * With `params`, a placeholder without a value among them is left out with one space beside it,
   * and warned about once per placeholder of the text (nvl-1026); without `params` the text comes
   * unfilled, for a later step to fill.
   */
  find(root: string, key: string, options?: I18nOptions): string | undefined;
  /**
   * The text of `key` under `root` to show to a person (the subject of a mail, a label, the `t`
   * helper of `@leyyo/template`): `find`'s text, else the text of the default language
   * (`callLanguage.defaultLocale`), else the key itself (nvl-1043). When the language asked for
   * has no text of its own, so the key or the text of another language goes out, it warns once per
   * text and language of the process (template-85). `find` stays for a text that may be missing.
   */
  show(root: string, key: string, options?: I18nOptions): string;
  /**
   * The language of the fallback chain whose text `find` gives for `key` under `root` (`tr`, or
   * `en` when only the default language has it); `undefined` when none has it. A caller tells a
   * missing translation from a found one with it (common-i18n's `find` hides the fallback).
   */
  languageOf(root: string, key: string, options?: Omit<I18nOptions, 'params'>): string | undefined;
  /**
   * Every text under `root` by key (`property.title`), each from the first language of the
   * fallback chain that has it; unfilled. Empty when there is none.
   */
  entries(root: string, options?: Omit<I18nOptions, 'params'>): Readonly<Record<string, string>>;
  /**
   * Sets the fallback chain: the languages a text is looked for in, best first, for a language
   * or locale. `undefined` goes back to the default, the language and its base language
   * (`tr-TR` → `tr`). A locale package sets it at startup (`@leyyo/i18n-locale`:
   * `pt-BR-x-legal` → `pt-BR` → `pt` → the default language).
   */
  useFallback(chain: ((language: string) => readonly string[]) | undefined): void;
  /**
   * Reads the asset files again.
   * @throws {DeveloperError} `leyyo.core.assets.invalid-file`, `leyyo.i18n.invalid-file`.
   */
  load(): void;
  /**
   * Adds a text server, loaded by `loadRemote`; one that can `watch` is loaded again on its
   * changes.
   */
  useRemote(source: RemoteI18nSource): void;
  /** Loads the text servers; their texts win over the files. */
  loadRemote(): Promise<void>;
  /** Changes while running. */
  readonly ota: {
    /** Sets texts of a language; they win over every other layer. */
    apply(language: string, entries: I18nEntries, options: I18nChangeOptions): void;
  };
  /**
   * Reads the files again whenever one changes (e.g. a Kubernetes ConfigMap update); a file that
   * fails is logged and the texts stay as they are. Returns a function that stops watching.
   */
  watch(): () => void;
  /**
   * The texts as the error text source of leyyo/core (`errorI18n`): the FQN of an error class,
   * `leyyo.entity.RecordNotFoundError`, is the text `RecordNotFoundError` of the root
   * `leyyo.entity.error`.
   */
  readonly errorSource: ErrorI18nSource;
  /** Forgets every text, server, change and the fallback chain. Only for tests. */
  $testReset(): void;
}

/** One layer: texts by language, root and key. */
type Layer = ReadonlyMap<string, ReadonlyMap<string, string>>;

const SEPARATOR = '\u0000';

const log = logger.named('leyyo.common-i18n.I18n');

class I18nImpl implements I18n {
  private _files: readonly Layer[] = [];
  /** The texts `show` warned about, by root, key and language. */
  private readonly _untranslated = new Set<string>();
  private readonly _unfilled = new Set<string>();
  private _remote: readonly Layer[] = [];
  private _ota = new Map<string, Map<string, string>>();
  private _remotes: readonly RemoteI18nSource[] = [];
  private _stops: readonly (() => void)[] = [];
  private _merged = new Map<string, Map<string, string>>();
  private _isLoaded = false;
  private _chain: ((language: string) => readonly string[]) | undefined;
  /** The languages of the application's own text files (origin `app`). */
  private _appFileLanguages: ReadonlySet<string> = new Set();
  /** The languages the application serves, with the default it was built for; see `_served`. */
  private _servedSet:
    { readonly languages: ReadonlySet<string> | undefined; readonly fallback: string } | undefined;
  /** The plural rules by language, made on first use. */
  private readonly _pluralRules = new Map<string, Intl.PluralRules>();
  /** Whether the texts load for `_served`, so a log line of the load does not ask again. */
  private _isServing = false;

  constructor() {
    // The default language policy accepts only the languages the application has texts in
    // (nvl-1033): a caller of another language gets the default language, its texts, formats and
    // Content-Language, as nestjs-i18n answers it, not English texts under German formats.
    languagePolicy.limitDefault(() => this._served());
  }

  readonly errorSource: ErrorI18nSource = {
    text: (key, locale) => {
      this._ensure();
      const at = key.lastIndexOf('.');
      if (at <= 0) {
        return undefined;
      }
      const root = `${key.slice(0, at)}.error`;
      const name = key.slice(at + 1);
      const found = this.languageOf(root, name, { language: locale });
      this._noteErrorText(root, name, locale, found);
      return found === undefined
        ? undefined
        : this._merged.get(found)?.get(`${root}${SEPARATOR}${name}`);
    },
    missing: (fqn, locale) => {
      const language = locale.split('-')[0] ?? locale;
      const at = fqn.lastIndexOf('.');
      // The messages in code are English, so an English caller misses nothing; an application
      // with no texts of its own has no translation to forget.
      if (at > 0 && language !== 'en' && this._served() !== undefined) {
        this._warnMissing(
          `${fqn.slice(0, at)}.error`,
          fqn.slice(at + 1),
          language,
          undefined,
          'The message of the error class is shown.',
        );
      }
    },
  };

  readonly ota = {
    apply: (language: string, entries: I18nEntries, options: I18nChangeOptions): void => {
      const layer = this._layer(entries, `ota of ${options.actor}`);
      const current = this._ota.get(language) ?? new Map<string, string>();
      for (const [k, v] of layer) {
        current.set(k, v);
      }
      this._ota.set(language, current);
      this._merge();
      log.info('texts changed', {
        language,
        actor: options.actor,
        reason: options.reason,
        count: layer.size,
      });
    },
  };

  get languages(): readonly string[] {
    this._ensure();
    return [...this._merged.keys()].sort();
  }

  find(root: string, key: string, options: I18nOptions = {}): string | undefined {
    this._ensure();
    const language = options.language ?? callLanguage.locale;
    const text = this._lookup(root, this._pluralOf(root, key, language, options.params), language);
    // Without params the text stays unfilled: a later step fills it (the `t` helper of
    // `@leyyo/template` from the data where it stands).
    return text === undefined || options.params === undefined
      ? text
      : this._fill(root, key, text, options.params);
  }

  /**
   * Fills the placeholders of a text with the params given; one without a value among them is
   * dropped with one space beside it and warned about once per placeholder of the text
   * (nvl-1026): a person never sees `{{orderNo}}` of a text that was meant to be filled.
   */
  private _fill(
    root: string,
    key: string,
    text: string,
    params: Readonly<Record<string, unknown>>,
  ): string {
    if (!text.includes('{{')) {
      return text;
    }
    const drop = (placeholder: string, name: string): string => {
      if (Object.hasOwn(params, name)) {
        return placeholder;
      }
      this._warnUnfilled(root, key, name);
      return '';
    };
    // Dropped before anything is filled, so a value that reads like a placeholder stays.
    const kept = text
      .replace(/ \{\{\s*([\w$.]+)\s*\}\}/g, drop)
      .replace(/\{\{\s*([\w$.]+)\s*\}\} ?/g, drop);
    return formatErrorText(kept, params);
  }

  private _warnUnfilled(root: string, key: string, name: string): void {
    const seen = `${root}${SEPARATOR}${key}${SEPARATOR}{{${name}}}`;
    if (this._unfilled.has(seen)) {
      return;
    }
    this._unfilled.add(seen);
    log.warn('a placeholder of a text has no value', {
      root,
      key,
      placeholder: name,
      hint: 'The placeholder is left out of the text, with one space beside it.',
      fix: `Pass "${name}" in the params of the text, or remove {{${name}}} from it.`,
    });
  }

  show(root: string, key: string, options: I18nOptions = {}): string {
    const locale = options.language ?? callLanguage.locale;
    const language = locale.split('-')[0] ?? locale;
    this._ensure();
    const found = this.languageOf(root, this._pluralOf(root, key, locale, options.params), {
      language: locale,
    });
    if (found !== undefined) {
      if ((found.split('-')[0] ?? found) !== language) {
        this._warnMissing(root, key, language, found);
      }
      return this.find(root, key, { ...options, language: locale }) ?? key;
    }
    // Not in the chain: the default language's text before the key, so a person never gets the
    // keys of a language nobody translated (nvl-1043).
    const fallback = callLanguage.defaultLocale;
    const shown =
      fallback === locale
        ? undefined
        : this.languageOf(root, this._pluralOf(root, key, fallback, options.params), {
            language: fallback,
          });
    this._warnMissing(root, key, language, shown);
    return shown === undefined
      ? key
      : (this.find(root, key, { ...options, language: fallback }) ?? key);
  }

  /**
   * Warns once per text and language that an error is told in another language than the call's:
   * its text is found in a language of the fallback chain other than the call's, or it is in no
   * language of the chain but in another file (the error's own message in code is told then). An
   * error with a text in no file is told by `errorSource.missing`: only the whole lookup knows
   * that no other key of the error (its rule, its variant) has a text either.
   */
  private _noteErrorText(
    root: string,
    key: string,
    locale: string,
    found: string | undefined,
  ): void {
    const language = locale.split('-')[0] ?? locale;
    if (found !== undefined) {
      if ((found.split('-')[0] ?? found) !== language) {
        this._warnMissing(root, key, language, found);
      }
      return;
    }
    const at = `${root}${SEPARATOR}${key}`;
    for (const texts of this._merged.values()) {
      if (texts.has(at)) {
        this._warnMissing(
          root,
          key,
          language,
          undefined,
          'The message of the error class is shown.',
        );
        return;
      }
    }
  }

  /** Warns once per text and language that `show` gives the key or another language's text. */
  private _warnMissing(
    root: string,
    key: string,
    language: string,
    found: string | undefined,
    missingHint = 'The key itself is shown.',
  ): void {
    const seen = `${root}${SEPARATOR}${key}${SEPARATOR}${language}`;
    if (this._untranslated.has(seen)) {
      return;
    }
    this._untranslated.add(seen);
    log.warn('a text is missing in the language of the call', {
      root,
      key,
      language,
      ...(found === undefined ? {} : { shownIn: found }),
      hint: found === undefined ? missingHint : `The ${found} text is shown.`,
      fix: `Add "${key}" under "${root}" to src/assets/i18n/${language}.json (or to the text server).`,
    });
  }

  languageOf(
    root: string,
    key: string,
    options: Omit<I18nOptions, 'params'> = {},
  ): string | undefined {
    this._ensure();
    const at = `${root}${SEPARATOR}${key}`;
    return this._chainOf(options.language ?? callLanguage.locale).find(
      (lang) => this._merged.get(lang)?.has(at) === true,
    );
  }

  entries(
    root: string,
    options: Omit<I18nOptions, 'params'> = {},
  ): Readonly<Record<string, string>> {
    this._ensure();
    const chain = this._chainOf(options.language ?? callLanguage.locale);
    const prefix = `${root}${SEPARATOR}`;
    const out: Record<string, string> = {};
    // The last of the chain first, so the better languages win.
    for (const lang of [...chain].reverse()) {
      for (const [k, v] of this._merged.get(lang) ?? []) {
        if (k.startsWith(prefix)) {
          out[k.slice(prefix.length)] = v;
        }
      }
    }
    return out;
  }

  useFallback(chain: ((language: string) => readonly string[]) | undefined): void {
    this._chain = chain;
  }

  load(): void {
    this._files = this._readFiles();
    this._isLoaded = true;
    this._merge();
  }

  useRemote(source: RemoteI18nSource): void {
    this._remotes = [...this._remotes, source];
    const stop = source.watch?.(() => {
      this.loadRemote().catch((e: unknown) => {
        log.error('remote texts could not be loaded again', BaseError.cast(e), {
          source: source.name,
        });
      });
    });
    if (stop !== undefined) {
      this._stops = [...this._stops, stop];
    }
  }

  async loadRemote(): Promise<void> {
    const loaded = await Promise.all(
      this._remotes.map(async (r) => ({ name: r.name, values: await r.load() })),
    );
    this._remote = loaded.map(({ name, values }) => this._languages(values, name));
    this._ensure();
    this._merge();
  }

  watch(): () => void {
    return packageAssets.watch('i18n', () => {
      try {
        this.load();
      } catch (e) {
        log.error('text files could not be read', BaseError.cast(e));
      }
    });
  }

  $testReset(): void {
    this._untranslated.clear();
    this._unfilled.clear();
    this._files = [];
    this._remote = [];
    this._ota = new Map();
    this._remotes = [];
    this._stops.forEach((stop) => {
      stop();
    });
    this._stops = [];
    this._merged = new Map();
    this._isLoaded = false;
    this._chain = undefined;
    this._appFileLanguages = new Set();
    this._servedSet = undefined;
  }

  private _ensure(): void {
    if (!this._isLoaded) {
      this.load();
    }
  }

  /**
   * The key of the plural form of `key` for `params.count` in `language` (nvl-1033): `key#one`,
   * `key#few`, ... by `Intl.PluralRules`, else `key#other`, else `key`; `key` itself without a
   * number in `count` or for a key that names a form already.
   */
  private _pluralOf(
    root: string,
    key: string,
    language: string,
    params: Readonly<Record<string, unknown>> | undefined,
  ): string {
    const count = params?.['count'];
    if (typeof count !== 'number' || !Number.isFinite(count) || key.includes('#')) {
      return key;
    }
    const form = this._pluralRulesOf(language)?.select(count);
    for (const candidate of form === undefined ? ['other'] : [form, 'other']) {
      const variant = `${key}#${candidate}`;
      if (this._lookup(root, variant, language) !== undefined) {
        return variant;
      }
    }
    return key;
  }

  /** The plural rules of a language, made once; `undefined` for a tag `Intl` does not take. */
  private _pluralRulesOf(language: string): Intl.PluralRules | undefined {
    let rules = this._pluralRules.get(language);
    if (rules === undefined) {
      try {
        rules = new Intl.PluralRules(language);
      } catch {
        return undefined;
      }
      this._pluralRules.set(language, rules);
    }
    return rules;
  }

  private _lookup(root: string, key: string, language: string): string | undefined {
    const at = `${root}${SEPARATOR}${key}`;
    for (const lang of this._chainOf(language)) {
      const text = this._merged.get(lang)?.get(at);
      if (text !== undefined) {
        return text;
      }
    }
    return undefined;
  }

  /** The languages to look in for `language`, best first. */
  private _chainOf(language: string): readonly string[] {
    if (this._chain !== undefined) {
      return this._chain(language);
    }
    const base = language.split('-')[0] ?? language;
    return base === language ? [language] : [language, base];
  }

  /** Every file as a layer of its language; a package's files come before the application's. */
  private _readFiles(): Layer[] {
    const app = new Set<string>();
    const layers = packageAssets.read('i18n').map((f) => {
      const language = f.name.slice(0, -'.json'.length);
      if (f.origin === 'app') {
        app.add(language);
      }
      return new Map([[language, this._layer(f.value, f.path)]]);
    });
    this._appFileLanguages = app;
    return layers;
  }

  /**
   * The languages the application has texts in, its own files, the remote texts and the texts
   * changed while running, with the default language; `undefined` when it has none of its own
   * (a package's texts say nothing of the languages the application serves).
   */
  private _served(): ReadonlySet<string> | undefined {
    if (this._isServing) {
      return undefined;
    }
    this._isServing = true;
    try {
      this._ensure();
    } finally {
      this._isServing = false;
    }
    const fallback = callLanguage.defaultLocale;
    if (this._servedSet?.fallback !== fallback) {
      const languages = new Set(this._appFileLanguages);
      for (const layer of [...this._remote, this._ota]) {
        for (const language of layer.keys()) {
          languages.add(language);
        }
      }
      this._servedSet = {
        languages: languages.size === 0 ? undefined : languages.add(fallback),
        fallback,
      };
    }
    return this._servedSet.languages;
  }

  private _languages(values: Readonly<Record<string, unknown>>, where: string): Layer {
    return new Map(
      Object.entries(values).map(([language, entries]) => [language, this._layer(entries, where)]),
    );
  }

  /**
   * The texts of one language, keyed by root and key.
   * @throws {DeveloperError} `leyyo.i18n.invalid-file` when it is not roots of texts.
   */
  private _layer(value: unknown, where: string): Map<string, string> {
    const out = new Map<string, string>();
    const isObject = (v: unknown): v is Record<string, unknown> =>
      typeof v === 'object' && v !== null && !Array.isArray(v);
    if (!isObject(value)) {
      throw new DeveloperError('leyyo.i18n.invalid-file', `${where} is not an object of roots`, {
        where,
        hint: 'The texts of a language are an object of roots, each root an object of texts by key.',
        fix: `Write ${where} as roots of texts: { "leyyo.entity.error": { "RecordNotFoundError": "..." } }`,
      });
    }
    for (const [root, entries] of Object.entries(value)) {
      if (!isObject(entries)) {
        throw new DeveloperError('leyyo.i18n.invalid-file', `${where}: ${root} is not an object`, {
          where,
          root,
          hint: 'A root holds its texts by key; a text directly under the language has no root to belong to.',
          fix: `Make ${root} in ${where} an object of texts: { "${root}": { "key": "Text" } }`,
        });
      }
      this._add(out, root, '', entries, where);
    }
    return out;
  }

  /** Adds the texts below a root; an object groups keys (`property` → `property.title`). */
  private _add(
    out: Map<string, string>,
    root: string,
    prefix: string,
    entries: Readonly<Record<string, unknown>>,
    where: string,
  ): void {
    for (const [name, text] of Object.entries(entries)) {
      const key = `${prefix}${name}`;
      if (typeof text === 'string') {
        out.set(`${root}${SEPARATOR}${key}`, text);
      } else if (typeof text === 'object' && text !== null && !Array.isArray(text)) {
        this._add(out, root, `${key}.`, text as Record<string, unknown>, where);
      } else {
        throw new DeveloperError(
          'leyyo.i18n.invalid-file',
          `${where}: ${root}.${key} is not a text`,
          {
            where,
            root,
            key,
            hint: 'A text is a string (or an object of nested texts); numbers, lists and null are not texts.',
            fix: `Write ${root}.${key} in ${where} as a string: { "${root}": { "${key}": "Text" } }`,
          },
        );
      }
    }
  }

  /** Builds the lookup: files, then text servers, then OTA; a later layer wins. */
  private _merge(): void {
    const merged = new Map<string, Map<string, string>>();
    for (const layer of [...this._files, ...this._remote, this._ota]) {
      for (const [language, entries] of layer) {
        const target = merged.get(language) ?? new Map<string, string>();
        for (const [k, v] of entries) {
          target.set(k, v);
        }
        merged.set(language, target);
      }
    }
    this._merged = merged;
    this._servedSet = undefined;
  }
}

/** The texts of the process: `i18n.find('leyyo.entity.OnDelete', 'mark')`. */
export const i18n: I18n = new I18nImpl();

// Back to the start in a test: testResets.$testRun() of @leyyo/core.
testResets.register('leyyo.common-i18n.i18n', () => {
  i18n.$testReset();
});
