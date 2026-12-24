import { peekFqn } from '../registry/fqn.ts';
import { DeveloperError, publicMessageOf, publicParamsOf, type BaseError } from './base.error.ts';
import { errorStateOf } from './error-state.ts';
import { internalParamsOf } from './param-tool.ts';
import type { ErrorParams } from './types.ts';

/** Source of translated error texts, e.g. a map loaded from files or set by a config server. */
export interface ErrorTextSource {
  /** Returns the template for `key` in `locale`, or `undefined` when there is none. */
  text(key: string, locale: string): string | undefined;
}

/**
 * In-memory text source whose entries can be replaced at runtime (e.g. pushed by a config server).
 * A locale like `tr-TR` falls back to `tr`.
 */
export class MapErrorTextSource implements ErrorTextSource {
  private readonly _texts = new Map<string, Map<string, string>>();

  /** Creates the source with optional initial texts, keyed by locale and then by error key. */
  constructor(texts: Readonly<Record<string, Readonly<Record<string, string>>>> = {}) {
    for (const [locale, entries] of Object.entries(texts)) {
      this.set(locale, entries);
    }
  }

  /** Adds or replaces texts of `locale`. */
  set(locale: string, entries: Readonly<Record<string, string>>): void {
    const map = this._texts.get(locale) ?? new Map<string, string>();
    for (const [key, value] of Object.entries(entries)) {
      map.set(key, value);
    }
    this._texts.set(locale, map);
  }

  /** Removes all texts of `locale`. */
  clear(locale: string): void {
    this._texts.delete(locale);
  }

  /** Returns the template for `key` in `locale` or in its base language. */
  text(key: string, locale: string): string | undefined {
    const base = locale.split('-')[0] ?? locale;
    return this._texts.get(locale)?.get(key) ?? this._texts.get(base)?.get(key);
  }
}

/** Fills `{{name}}` placeholders from params; unknown placeholders are left as they are. */
export function formatErrorText(template: string, params: ErrorParams): string {
  return template.replace(/\{\{\s*([\w$.]+)\s*\}\}/g, (placeholder, key: string) => {
    if (!Object.hasOwn(params, key)) {
      return placeholder;
    }
    const value = params[key];
    return Array.isArray(value) ? value.map(paramText).join(', ') : paramText(value);
  });
}

/**
 * Fills a template for the service itself (the error's own message, the log): also from the params
 * under `$internal`; a param of the same name outside it wins, as in the log.
 * @internal
 */
export function formatOwnText(template: string, params: ErrorParams): string {
  const internal = internalParamsOf(params);
  return formatErrorText(template, internal === undefined ? params : { ...internal, ...params });
}

/**
 * Fills a template for a caller: a placeholder of a param under `$internal` is dropped with one
 * space beside it, never filled and never shown (`GET {{url}} did not answer` -> `GET did not
 * answer`). With `isUnknownDropped` one without a param is dropped too.
 * @internal
 */
export function formatPublicText(
  template: string,
  params: ErrorParams,
  isUnknownDropped = false,
): string {
  const internal = internalParamsOf(params);
  if (internal === undefined && !isUnknownDropped) {
    return formatErrorText(template, params);
  }
  const drop = (placeholder: string, key: string): string => {
    if (key === '$internal') {
      return '';
    }
    const isDropped =
      !Object.hasOwn(params, key) &&
      (isUnknownDropped || (internal !== undefined && Object.hasOwn(internal, key)));
    return isDropped ? '' : placeholder;
  };
  // Dropped before anything is filled, so a value that reads like a placeholder stays.
  const kept = template
    .replace(/ \{\{\s*([\w$.]+)\s*\}\}/g, drop)
    .replace(/\{\{\s*([\w$.]+)\s*\}\} ?/g, drop);
  return formatErrorText(kept, params);
}

/**
 * The text of one param: objects as JSON (bigints as digits). It never throws, because it runs
 * where an error is built or answered: a cycle, a throwing getter or an object without a
 * prototype gives its tag (`[object Object]`) instead.
 */
function paramText(value: unknown): string {
  if (typeof value !== 'object' || value === null) {
    return String(value);
  }
  try {
    const json = JSON.stringify(value, (_key, item: unknown) =>
      typeof item === 'bigint' ? item.toString() : item,
    ) as string | undefined;
    return json ?? Object.prototype.toString.call(value);
  } catch {
    return Object.prototype.toString.call(value);
  }
}

/**
 * Returns the message of `error` in `locale`. The template is looked up by the key of a developer
 * error, the validator of a rule violation (`rule`, first with its `$variant`: `Integer#at-least`),
 * the FQN of the error's class, then its name, each first with the error's `$variant`
 * (`TypeMismatchError#reason`);
 * the error's own message is used when none is found.
 */
export function localizeError(error: BaseError, locale: string, source: ErrorTextSource): string {
  // The text goes to the caller: filled with the masked params, like the message of its JSON.
  const template = findErrorText(error, locale, source);
  // The error of another service came without its `$internal`, so a text of this service may name a
  // param it never got: that placeholder is dropped as an internal one is.
  return template === undefined
    ? publicMessageOf(error)
    : formatPublicText(template, publicParamsOf(error), errorStateOf(error)?.isRevived === true);
}

/**
 * The template of `error` in `locale`, looked up like `localizeError` does; `undefined` when the
 * source has none, so the error's own message (English) stands.
 */
export function findErrorText(
  error: BaseError,
  locale: string,
  source: ErrorTextSource,
): string | undefined {
  const rule = error.params['rule'];
  const variant = error.params['$variant'];
  const fqn = peekFqn(error.constructor);
  const hasVariant = typeof variant === 'string';
  const keys = [
    error instanceof DeveloperError ? error.code : undefined,
    typeof rule === 'string' && hasVariant ? `${rule}#${variant}` : undefined,
    typeof rule === 'string' ? rule : undefined,
    // An error of a class with more than one sentence (`TypeMismatchError#reason`).
    fqn !== undefined && hasVariant ? `${fqn}#${variant}` : undefined,
    hasVariant ? `${error.name}#${variant}` : undefined,
    fqn,
    error.name,
  ];
  let template: string | undefined;
  for (const key of keys) {
    template ??= key === undefined ? undefined : source.text(key, locale);
  }
  return template;
}
