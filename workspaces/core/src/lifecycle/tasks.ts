import { DeveloperError } from '../errors/base.error.ts';

/** A task a package or the application offers to `leyyo run <task>`. */
export interface TaskSpec {
  /** Dotted kebab-case, the package's area first: `entity.schema`. */
  readonly name: string;
  /** One sentence for `leyyo run` without a task. */
  readonly description: string;
  /**
   * Does the work, with the application's config and connections open (the bootstrap stage ran;
   * no server listens and no consumer takes messages). Throws to fail the run.
   * @param args What followed the task name on the command line.
   */
  run(args: readonly string[]): Promise<void>;
}

/** The task a process was started for, and its arguments. */
export interface TaskRequest {
  readonly name: string;
  readonly args: readonly string[];
  /** Whether the process exits once the task ends (a run of the CLI); not in tests. */
  readonly shouldExit: boolean;
}

/**
 * Tasks of `leyyo run <task>`: work that needs the application's config and connections but is
 * not the application serving (creating collections and indexes, replaying dead letters). The CLI
 * starts the application's entry with `LEYYO_TASK` (and `LEYYO_TASK_ARGS`, a JSON array); the
 * lifecycle then runs the bootstrap stage only (connections open, consumers stay unmounted, no
 * server listens), runs the task, shuts down and exits. `LEYYO_TASK=list` prints the tasks.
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
  /** The task this process was started for; `undefined` for a normal start. */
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
  /**
   * Forgets the request; the tasks stay, as the modules that defined them are not loaded again.
   * Only for tests.
   */
  $testReset(): void;
}

const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*(\.[a-z][a-z0-9]*(-[a-z0-9]+)*)+$/;

class TasksImpl implements Tasks {
  private readonly _tasks = new Map<string, TaskSpec>();
  private _requested: TaskRequest | undefined = this._fromEnv();

  define(spec: TaskSpec): void {
    if (!NAME.test(spec.name)) {
      throw new DeveloperError('leyyo.core.task.invalid-name', `Invalid task name: ${spec.name}`, {
        name: spec.name,
        hint: 'A task is named on the command line (leyyo run entity.schema); dotted kebab-case with the area first keeps the names of the packages apart.',
        fix: "Name the task <area>.<name> in kebab-case: tasks.define({ name: 'entity.schema', ... }).",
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
    return this._requested;
  }

  get isTask(): boolean {
    return this._requested !== undefined;
  }

  $testRequest(name: string, args: readonly string[] = [], shouldExit = false): void {
    this._requested = { name, args, shouldExit };
  }

  $testReset(): void {
    this._requested = undefined;
  }

  /** The request of the CLI: `LEYYO_TASK` and `LEYYO_TASK_ARGS` (a JSON array of strings). */
  private _fromEnv(): TaskRequest | undefined {
    const name = process.env['LEYYO_TASK'];
    if (name === undefined || name === '') {
      return undefined;
    }
    let args: readonly string[] = [];
    try {
      const parsed: unknown = JSON.parse(process.env['LEYYO_TASK_ARGS'] ?? '[]');
      if (Array.isArray(parsed)) {
        args = parsed.map((a) => String(a));
      }
    } catch {
      // Arguments that are not a JSON array are left out; the task sees none.
    }
    return { name, args, shouldExit: true };
  }
}

/** The tasks of `leyyo run <task>`. */
export const tasks: Tasks = new TasksImpl();
