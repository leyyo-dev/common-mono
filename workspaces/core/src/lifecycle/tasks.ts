import { DeveloperError } from '../errors/base.error.ts';
import { isolatedWorkerMode } from '../isolated/worker-mode.ts';

/** A task a package or the application offers to `leyyo run <task>`. */
export interface TaskSpec {
  /**
   * Dotted kebab-case, the package's area first: `entity.schema`. A command of the application
   * (`isCommand`) may be one word: `import-users`.
   */
  readonly name: string;
  /** One sentence for `leyyo run` without a task. */
  readonly description: string;
  /**
   * Does the work, with the application's config and connections open (the bootstrap stage ran;
   * no server listens and no consumer takes messages). Throws to fail the run.
   * @param args What followed the task name on the command line.
   * @param signal Aborted when the process is asked to stop (`SIGTERM`): a long task ends its work
   * then. It has half of the stop's time; after that the process closes and exits with 143.
   */
  run(args: readonly string[], signal: AbortSignal): Promise<void>;
  /**
   * A command of the application's own command line (a class of `@Command`, registered at the
   * start): it is the application's, so its name needs no area, and the first argument of the
   * process selects it (`node dist/main.js import-users --file users.csv`).
   */
  readonly isCommand?: boolean;
}

/** The task a process was started for, and its arguments. */
export interface TaskRequest {
  readonly name: string;
  readonly args: readonly string[];
  /** Whether the process exits once the task ends (a run of the CLI); not in tests. */
  readonly shouldExit: boolean;
  /**
   * Whether the arguments of the process asked for it (`node dist/main.js <command>`), not
   * `LEYYO_TASK`: a name nothing defines is then a usage error (`CommandUsageError`), and `help`
   * prints the commands.
   */
  readonly isArgv?: boolean;
  /**
   * Whether `LEYYO_TASK_ARGS` is not a JSON array of texts: the start stops with a usage error, as
   * a task without the arguments meant for it may do more than asked (`--dry-run`).
   */
  readonly hasInvalidArgs?: boolean;
}

/**
 * Tasks of `leyyo run <task>`: work that needs the application's config and connections but is
 * not the application serving (creating collections and indexes, replaying dead letters). The CLI
 * starts the application's entry with `LEYYO_TASK` (and `LEYYO_TASK_ARGS`, a JSON array); the
 * lifecycle then runs the bootstrap stage only (connections open, consumers stay unmounted, no
 * server listens), runs the task, shuts down and exits. `LEYYO_TASK=list` prints the tasks.
 *
 * An application with commands (`@Command`) is asked by its own arguments too, without the CLI:
 * `node dist/main.js <command> [--option value ...]` runs the command (or any task) the first
 * argument names, `--help` lists them. `LEYYO_TASK` wins over the arguments; an application
 * without commands never reads them.
 */
export interface Tasks {
  /**
   * Adds a task; packages call it while they load.
   * @throws {DeveloperError} `leyyo.core.task.invalid-name`, `leyyo.core.task.duplicate`.
   */
  define(spec: TaskSpec): void;
  /** Every task, in the order they were defined. */
  list(): readonly TaskSpec[];
  /** The task of a name. */
  find(name: string): TaskSpec | undefined;
  /**
   * The task this process was started for; `undefined` for a normal start. From `LEYYO_TASK`, else,
   * once the application has a command, from the first argument of the process: a word is the
   * name, `help`, `--help` and `-h` ask for `help`; an argument that starts with `-` is the
   * application's own and asks for nothing. An isolated worker reads no arguments.
   */
  readonly requested: TaskRequest | undefined;
  /**
   * Whether the process runs a task: hosts that take messages (listeners, workers, subscribers)
   * do not mount them then.
   */
  readonly isTask: boolean;
  /**
   * Starts the next lifecycle as a run of `name`, without exiting unless `shouldExit` (a test
   * that stubs `process.exit`). Only for tests.
   */
  $testRequest(name: string, args?: readonly string[], shouldExit?: boolean): void;
  /** Reads the request of the environment again, as when the process starts. Only for tests. */
  $testReadEnv(): void;
  /**
   * Forgets the request; the tasks stay, as the modules that defined them are not loaded again.
   * Only for tests.
   */
  $testReset(): void;
}

const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*(\.[a-z][a-z0-9]*(-[a-z0-9]+)*)+$/;
/** The name of a command: as a task's, the area optional. */
const COMMAND_NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*(\.[a-z][a-z0-9]*(-[a-z0-9]+)*)*$/;
/** The names the lifecycle answers itself; no task takes them. */
const RESERVED: readonly string[] = ['list', 'help'];
/** The first arguments that ask for the help of the commands. */
const HELP: readonly string[] = ['help', '--help', '-h'];

class TasksImpl implements Tasks {
  private readonly _tasks = new Map<string, TaskSpec>();
  private _requested: TaskRequest | undefined = this._fromEnv();

  define(spec: TaskSpec): void {
    const isNamed = (spec.isCommand === true ? COMMAND_NAME : NAME).test(spec.name);
    if (!isNamed || RESERVED.includes(spec.name)) {
      throw new DeveloperError('leyyo.core.task.invalid-name', `Invalid task name: ${spec.name}`, {
        name: spec.name,
        hint:
          spec.isCommand === true
            ? 'A command is named on the command line (node dist/main.js import-users): kebab-case, dotted when it has an area; list and help are answered by the start itself.'
            : 'A task is named on the command line (leyyo run entity.schema); dotted kebab-case with the area first keeps the names of the packages apart.',
        fix:
          spec.isCommand === true
            ? "Name the command in kebab-case: @Command({ name: 'import-users', ... })."
            : "Name the task <area>.<name> in kebab-case: tasks.define({ name: 'entity.schema', ... }).",
      });
    }
    if (this._tasks.has(spec.name)) {
      throw new DeveloperError('leyyo.core.task.duplicate', `Task ${spec.name} is defined twice`, {
        name: spec.name,
        hint: 'leyyo run finds a task by its name; two tasks of one name would leave it unclear which runs.',
        fix: `Define ${spec.name} once (when its package loads), or give the second task another name.`,
      });
    }
    this._tasks.set(spec.name, spec);
  }

  list(): readonly TaskSpec[] {
    return [...this._tasks.values()];
  }

  find(name: string): TaskSpec | undefined {
    return this._tasks.get(name);
  }

  get requested(): TaskRequest | undefined {
    return this._requested ?? this._fromArgv();
  }

  get isTask(): boolean {
    return this.requested !== undefined;
  }

  $testRequest(name: string, args: readonly string[] = [], shouldExit = false): void {
    this._requested = { name, args, shouldExit };
  }

  $testReadEnv(): void {
    this._requested = this._fromEnv();
  }

  $testReset(): void {
    this._requested = undefined;
  }

  /**
   * The request of the arguments of the process, read at each ask: commands are registered at
   * the start, after this module loaded. Only an application with a command reads them.
   */
  private _fromArgv(): TaskRequest | undefined {
    const [first, ...rest] = process.argv.slice(2);
    if (first === undefined || isolatedWorkerMode.isActive) {
      return undefined;
    }
    if (![...this._tasks.values()].some((t) => t.isCommand === true)) {
      return undefined;
    }
    if (HELP.includes(first)) {
      return { name: 'help', args: rest, shouldExit: true, isArgv: true };
    }
    return first.startsWith('-')
      ? undefined
      : { name: first, args: rest, shouldExit: true, isArgv: true };
  }

  /** The request of the CLI: `LEYYO_TASK` and `LEYYO_TASK_ARGS` (a JSON array of strings). */
  private _fromEnv(): TaskRequest | undefined {
    const name = process.env['LEYYO_TASK'];
    if (name === undefined || name === '') {
      return undefined;
    }
    const text = process.env['LEYYO_TASK_ARGS'] ?? '';
    let args: unknown;
    try {
      args = text === '' ? [] : JSON.parse(text);
    } catch {
      args = undefined;
    }
    // This runs while the module loads: the start reports it.
    return Array.isArray(args) && args.every((a) => typeof a === 'string')
      ? { name, args, shouldExit: true }
      : { name, args: [], shouldExit: true, hasInvalidArgs: true };
  }
}

/** The tasks of `leyyo run <task>`. */
export const tasks: Tasks = new TasksImpl();
