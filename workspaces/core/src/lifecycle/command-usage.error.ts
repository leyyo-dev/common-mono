import { BaseError } from '../errors/base.error.ts';
import { ErrorDef } from '../errors/error-def.ts';
import { FQN } from '../leyyo/namespace.ts';

/**
 * The command line of the application was used wrongly: a command nothing defines, an option the
 * command does not declare, or options that do not pass its DTO (the `ValidationError` is wrapped:
 * `CommandUsageError.from`, its first cause).
 * The start prints its message and `usage` on stderr and exits with `exitCode`, without a log
 * line: it is the caller's mistake, not a failure of the application.
 */
@ErrorDef(FQN, {
  status: 400,
  message: '{{reason}}',
  group: 'validation',
})
export class CommandUsageError extends BaseError {
  /** The exit code of a usage error, as shells and most tools use it. */
  static readonly exitCode = 2;

  /**
   * Creates the error.
   * @param command The command asked for.
   * @param reason What is wrong, one line per problem.
   * @param usage The help text that shows how it is used.
   */
  constructor(command: string, reason: string, usage: string) {
    super({ command, reason, usage });
  }

  /** The help text of the command, or of the commands for an unknown one. */
  get usage(): string {
    return this.params['usage'] as string;
  }
}
