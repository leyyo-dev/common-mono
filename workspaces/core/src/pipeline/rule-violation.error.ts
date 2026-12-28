import { ErrorDef } from '../errors/error-def.ts';
import { UnprocessableContentError } from '../errors/http.errors.ts';
import { FQN } from '../leyyo/namespace.ts';
import type { ErrorParams } from '../errors/types.ts';

/** A value breaks a validator. Its code is the validator's FQN, also the i18n key of its text. */
// An item of a `ValidationError`, which has the frames.
@ErrorDef(FQN, { status: 422, group: 'validation', hasFrames: false })
export class RuleViolationError extends UnprocessableContentError {
  /** Where the value is, e.g. `$.user.name`. */
  get path(): string {
    return this.params['path'] as string;
  }

  /**
   * The violation of a validator at `path`: its message, or the message of the variant its check
   * named (`$variant`: `Width must be at least {{limit}} pixels`), for a rule of a field and of a
   * class alike.
   */
  static of(
    spec: {
      readonly fqn: string;
      readonly message: string;
      readonly variants?: Readonly<Record<string, string>>;
    },
    path: string,
    params: ErrorParams,
  ): RuleViolationError {
    const variant = params['$variant'];
    const message =
      (typeof variant === 'string' ? spec.variants?.[variant] : undefined) ?? spec.message;
    return new RuleViolationError(message, { ...params, path, rule: spec.fqn });
  }
}
