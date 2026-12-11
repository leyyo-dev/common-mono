import { Config } from '../config/decorators.ts';
import { deployment } from '../config/deployment.ts';
import { config } from '../config/engine.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { Field } from '../pipeline/rules.ts';
import { tasks } from './tasks.ts';

/** Whether the schema steps run when the application starts (`SCHEMA_*`). */
@Config('leyyo.core.SchemaConfig', { prefix: 'SCHEMA', onDemand: true })
export class SchemaConfig {
  /**
   * `SCHEMA_ON_START`: runs every schema step at bootstrap (`schemaSteps`), so a developer never
   * runs `leyyo run core.schema` by hand. On by default in `development` and `test`, off in
   * `staging` and `production` (`DEPLOY_ENV`): there a deploy step makes the schema (a Job or an
   * init container running `leyyo run core.schema`), since pods would race to build it, a large
   * index would hold the start, and the application's database user should not change the schema.
   */
  @Field('boolean | undefined')
  onStart?: boolean;
}

/** What a package makes in its database: collections, tables, indexes. */
export interface SchemaStep {
  /** Its name, the package's area: `entity`, `delayed`. */
  readonly name: string;
  /**
   * What it would make, one line per collection or table with its indexes, for `--dry-run`: only
   * what is missing where the step can tell; none prints `up to date`.
   */
  plan(): readonly string[] | Promise<readonly string[]>;
  /** Makes what is missing and leaves what exists; may run again and on several pods. */
  apply(): Promise<void>;
}

/**
 * The schema of the application in one place: every package that keeps data registers its step
 * (`schemaSteps.add`), and one deploy step makes them all, `leyyo run core.schema` (a Job or an
 * init container in staging and production), while `SCHEMA_ON_START` makes them at the start of a
 * developer's application. Each package runs its own step at start, from its host, once its store
 * is open, when `isOnStart` says so.
 */
export interface SchemaSteps {
  /**
   * Adds a step; a package calls it while it loads.
   * @throws {DeveloperError} `leyyo.core.schema.duplicate` for a name given twice.
   */
  add(step: SchemaStep): void;
  /** The steps, in the order they were added. */
  list(): readonly SchemaStep[];
  /**
   * Whether a step runs at start: its own setting when it has one (`ENTITY_SCHEMA_ON_START`), else
   * `SCHEMA_ON_START`, else on in `development` and `test` only (`deployment.environment`, so a
   * process that states no environment counts as production); never in a run of `leyyo run`.
   */
  isOnStart(own?: boolean): boolean;
  /**
   * The task `core.schema`: every step, or those of `--step <name>` (repeatable); `--dry-run`
   * prints their plans and changes nothing.
   * @throws {DeveloperError} `leyyo.core.schema.invalid-argument`, `leyyo.core.schema.unknown-step`.
   */
  run(args: readonly string[]): Promise<void>;
  /** Forgets the steps, the ones of the loaded packages too. Only for tests. */
  $testReset(): void;
}

/** The name of a step: kebab-case words, dotted. */
const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*(\.[a-z][a-z0-9]*(-[a-z0-9]+)*)*$/;

const TASK = 'core.schema';

class SchemaStepsImpl implements SchemaSteps {
  // Added once, when its package loads, like a task: `testResets` never clears them, or a test
  // file that resets everything would lose the steps of the packages it loaded.
  private readonly _steps = new Map<string, SchemaStep>();

  add(step: SchemaStep): void {
    if (!NAME.test(step.name)) {
      throw new DeveloperError(
        'leyyo.core.schema.invalid-name',
        `Invalid schema step name: ${step.name}`,
        {
          name: step.name,
          hint: 'A step is named by the area of its package, kebab-case: entity, delayed.',
          fix: "Name the step after its area: schemaSteps.add({ name: 'delayed', plan, apply }).",
        },
      );
    }
    if (this._steps.has(step.name)) {
      throw new DeveloperError(
        'leyyo.core.schema.duplicate',
        `Schema step ${step.name} is added twice`,
        {
          name: step.name,
          hint: 'A package adds its step once, when it loads; two copies of the package, or two packages of one area, add it twice.',
          fix: 'Load one copy of the package (npm ls), or give the second step a name of its own.',
        },
      );
    }
    this._steps.set(step.name, step);
  }

  list(): readonly SchemaStep[] {
    return [...this._steps.values()];
  }

  isOnStart(own?: boolean): boolean {
    if (tasks.isTask) {
      return false;
    }
    const given = own ?? config.get(SchemaConfig).onStart;
    // Production until the environment is stated: a forgotten DEPLOY_ENV never changes a schema.
    const environment = deployment.environment;
    return given ?? (environment === 'development' || environment === 'test');
  }

  async run(args: readonly string[]): Promise<void> {
    let isDryRun = false;
    const names: string[] = [];
    for (let at = 0; at < args.length; at++) {
      const arg = args[at] ?? '';
      if (arg === '--dry-run') {
        isDryRun = true;
      } else if (arg === '--step' && (args[at + 1] ?? '') !== '') {
        names.push(args[at + 1] ?? '');
        at++;
      } else if (arg.startsWith('--step=') && arg.length > '--step='.length) {
        names.push(arg.slice('--step='.length));
      } else {
        throw new DeveloperError(
          'leyyo.core.schema.invalid-argument',
          `${TASK} does not take ${arg === '' ? 'an empty argument' : arg}`,
          {
            argument: arg,
            hint: `${TASK} takes --dry-run (print the plans only) and --step <name> (only that step, repeatable).`,
            fix: `Run leyyo run ${TASK} --dry-run to see the plans, then leyyo run ${TASK} to apply them.`,
          },
        );
      }
    }
    const unknown = names.filter((n) => !this._steps.has(n));
    if (unknown.length > 0) {
      throw new DeveloperError(
        'leyyo.core.schema.unknown-step',
        `No schema step ${unknown.join(', ')}`,
        {
          steps: unknown,
          known: [...this._steps.keys()],
          hint: 'A step exists once its package is loaded by the application.',
          fix: `Name one of: ${[...this._steps.keys()].join(', ') || '(none; import the packages that keep data)'}.`,
        },
      );
    }
    // Every name was checked above, so each finds its step.
    const steps =
      names.length === 0 ? this.list() : this.list().filter((s) => names.includes(s.name));
    for (const step of steps) {
      if (isDryRun) {
        const lines = await step.plan();
        // Nothing is changed by a dry run; the header says what the step would do (outbox-63).
        process.stdout.write(
          lines.length === 0
            ? `${step.name} --dry-run: up to date\n`
            : `${step.name} --dry-run: would run ${String(lines.length)} statement${lines.length === 1 ? '' : 's'}\n${lines.map((l) => `  ${l}\n`).join('')}`,
        );
      } else {
        await step.apply();
        process.stdout.write(`${step.name}: ensured\n`);
      }
    }
  }

  $testReset(): void {
    this._steps.clear();
  }
}

/** The schema steps of the application and the task `core.schema`. */
export const schemaSteps: SchemaSteps = new SchemaStepsImpl();

// `leyyo run core.schema [--dry-run] [--step <name>]`; defined once, when the module loads.
if (tasks.find(TASK) === undefined) {
  tasks.define({
    name: TASK,
    description: 'Makes the collections, tables and indexes of every package that keeps data',
    run: (args) => schemaSteps.run(args),
  });
}
