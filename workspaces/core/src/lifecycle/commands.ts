import path from 'node:path';
import type { Container } from '../di/container.ts';
import { classSources } from '../di/class-sources.ts';
import type { AbstractType } from '../di/token.ts';
import { DeveloperError } from '../errors/base.error.ts';
import { parseInput, runPipes } from '../pipeline/input.ts';
import { fieldsOf, isDto, type FieldSpec } from '../pipeline/rules.ts';
import { ValidationError } from '../pipeline/validation.error.ts';
import { builtin } from '../registry/builtins.ts';
import { registry as globalRegistry, type AnyClass } from '../registry/registry.ts';
import { testResets } from '../registry/test-resets.ts';
import { formatType, type TypeNode } from '../types/node.ts';
import { CommandUsageError } from './command-usage.error.ts';
import { tasks } from './tasks.ts';

/** The options of `@Command`. */
export interface CommandOptions {
  /**
   * The word that selects the command on the command line (`node dist/main.js import-users`):
   * kebab-case, dotted when it has an area (`users.import`); never `list` or `help`.
   */
  readonly name: string;
  /** One sentence for `--help`. */
  readonly description: string;
  /**
   * The DTO of the options: each field is an option, `--dry-run` for `dryRun`, cast and
   * validated like any input of the DTO (types, defaults, rules). A command without it takes no
   * options.
   */
  readonly options?: AbstractType;
  /** One sentence per option for `--help`, by field name: `{ file: 'The CSV file to read' }`. */
  readonly help?: Readonly<Record<string, string>>;
}

/**
 * What a class of `@Command` does: `run` gets the options, cast into the DTO of the command, and
 * the arguments that are no options (`import-users a.csv b.csv`, and all after `--`). It throws
 * to fail the run (exit code 1). `signal` aborts when the process is asked to stop (`SIGTERM`): a
 * long command ends its work then.
 */
export interface CommandHandler<O = undefined> {
  run(options: O, args: readonly string[], signal: AbortSignal): void | Promise<void>;
}

/** An option of a command, as `--help` shows it. */
export interface CommandOptionInfo {
  /** The field of the DTO: `dryRun`. */
  readonly field: string;
  /** The option on the command line: `--dry-run`. */
  readonly flag: string;
  /** The type of the field as written, without `undefined`: `leyyo.core.Integer`. */
  readonly type: string;
  /** Whether it takes no value (`--dry-run`, `--no-dry-run`): a boolean field. */
  readonly isFlag: boolean;
  /** Whether it may be given several times: a list field. */
  readonly isMany: boolean;
  /** Whether the command fails without it. */
  readonly isRequired: boolean;
  /** The value it has when it is left out, when the DTO gives one. */
  readonly initial: unknown;
  /** Its sentence in `help` of `@Command`. */
  readonly description: string | undefined;
}

/** A command, as the start registered it. */
export interface CommandInfo {
  readonly name: string;
  readonly description: string;
  /** The class of `@Command`. */
  readonly target: AnyClass;
  readonly options: readonly CommandOptionInfo[];
}

/** The arguments of a command, split: the options cast into its DTO and the rest. */
export interface CommandInput {
  /** The options, cast and validated; `undefined` for a command without a DTO. */
  readonly options: unknown;
  /** The arguments that are no options, in their order. */
  readonly args: readonly string[];
}

/**
 * The members of `Commands` only the lifecycle uses.
 * @internal
 */
interface CommandsLeyyo {
  /**
   * Registers the classes of `@Command` that `container` sees as tasks, run from it; then
   * answers what the process was asked for before anything opens: `help` (and `<command>
   * --help`) is printed, the arguments of a command are checked.
   * @returns `true` when the help was printed: the start ends there.
   * @throws {DeveloperError} `leyyo.core.command.no-run`, `leyyo.core.command.invalid-options`,
   * `leyyo.core.command.duplicate`, `leyyo.core.task.invalid-name`.
   * @throws {CommandUsageError} for a name nothing defines (asked by the arguments of the
   * process) and for arguments the command does not take.
   */
  prepare(container: Container): boolean;
}

/**
 * The commands of the application's own command line: classes of `@Command`, created by the
 * container and registered as tasks at the start, so `node dist/main.js <command> [--option value
 * ...]` (and `leyyo run <command>`) runs one as a task runs: the bootstrap stage only, the
 * command, the shutdown, exit code 0; 1 when it throws, 2 for a usage error.
 */
export interface Commands {
  /** The registered commands, in the order of their classes. */
  list(): readonly CommandInfo[];
  /** The command of a name. */
  find(name: string): CommandInfo | undefined;
  /**
   * Splits the arguments of a command and casts its options through its DTO: `--name value`,
   * `--name=value`, a boolean as `--name` or `--no-name`, a list by repeating the option;
   * `--` ends the options. The names are the fields' in kebab-case.
   * @throws {CommandUsageError} for an option the DTO does not declare, an option without its
   * value, and options that do not pass the DTO (a missing one, a wrong type, a broken rule).
   * @throws {DeveloperError} `leyyo.core.command.unknown` for a name that is no command.
   */
  parse(name: string, args: readonly string[]): CommandInput;
  /**
   * The help text: of a command (its usage line, description and options), or without a name the
   * list of the commands and of the other tasks.
   * @throws {DeveloperError} `leyyo.core.command.unknown` for a name that is no command.
   */
  usage(name?: string): string;
  /**
   * Members only the lifecycle uses.
   * @internal
   */
  readonly $leyyo: CommandsLeyyo;
  /** Forgets the container of the last start; the commands stay, as their tasks do. Only for tests. */
  $testReset(): void;
}

/** A command name: kebab-case, dotted when it has an area. */
const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*(\.[a-z][a-z0-9]*(-[a-z0-9]+)*)*$/;

/** The definition of `@Command`. */
const commandDef = builtin('leyyo.core.Command', () =>
  globalRegistry.define<CommandOptions, 'class'>({
    fqn: 'leyyo.core.Command',
    targets: ['class'],
    inherit: 'none',
    category: 'command',
    stereotype: 'command',
    validate(options) {
      const given = options as Partial<CommandOptions> | undefined;
      if (
        typeof given?.name !== 'string' ||
        !NAME.test(given.name) ||
        typeof given.description !== 'string' ||
        given.description.trim() === ''
      ) {
        throw new DeveloperError(
          'leyyo.core.command.invalid',
          `@Command needs a kebab-case name and a description: ${JSON.stringify(given?.name)}`,
          {
            name: given?.name,
            hint: 'A command is selected by its name on the command line (node dist/main.js import-users) and listed with its description by --help.',
            fix: "Give both: @Command({ name: 'import-users', description: 'Imports users from a CSV file', options: ImportUsersOptions }).",
          },
        );
      }
    },
  }),
);

/** The decorator `@Command(...)` answers. */
type CommandDecorator = ReturnType<typeof commandDef.decorate>;

/**
 * Makes a class a command of the application's command line: the container creates it (it
 * injects like a service, without `@Injectable`), the start registers it as a task under its
 * name, and `node dist/main.js <name> [--option value ...]` runs its `run` with the options cast
 * through the DTO, then exits. Import its file from the entry, like every class the start sees.
 * ```ts
 * @Dto()
 * class ImportUsersOptions {
 *   @Field('leyyo.core.PlainText') file!: string;
 *   @Field('leyyo.core.Integer<{ min: 1, default: 100 }>') batch!: number;
 *   @Field('boolean | undefined') dryRun?: boolean;
 * }
 *
 * @Command({ name: 'import-users', description: 'Imports users from a CSV file', options: ImportUsersOptions })
 * export class ImportUsersCommand implements CommandHandler<ImportUsersOptions> {
 *   private readonly users = inject(UserService);
 *   async run(options: ImportUsersOptions): Promise<void> { ... }
 * }
 * ```
 * @throws {DeveloperError} `leyyo.core.command.invalid` without a kebab-case name or a description.
 */
export const Command = commandDef.factory((options: CommandOptions) => {
  const decorate = commandDef.decorate(options);
  return (value: Parameters<CommandDecorator>[0], context: ClassDecoratorContext) => {
    classSources.record(context.metadata, true);
    decorate(value, context);
  };
});

/** A registered command with what its run needs. */
interface Entry extends CommandInfo {
  readonly dto: AnyClass | undefined;
  readonly fields: ReadonlyMap<string, CommandOptionInfo>;
}

/** The first arguments of a command that ask for its help. */
const HELP: readonly string[] = ['--help', '-h'];

const isUndefined = (node: TypeNode): boolean => node.kind === 'ref' && node.name === 'undefined';

/** The node without its `undefined` member. */
const definedOf = (node: TypeNode): TypeNode => {
  if (node.kind !== 'union') {
    return node;
  }
  const items = node.items.filter((i) => !isUndefined(i));
  const [first] = items;
  return items.length === 1 && first !== undefined ? first : { kind: 'union', items };
};

/** Whether every value of the node is a boolean: the option takes no value. */
const isFlagNode = (node: TypeNode): boolean => {
  const defined = definedOf(node);
  if (defined.kind === 'union') {
    return defined.items.every((i) => isFlagNode(i));
  }
  if (defined.kind === 'literal') {
    return typeof defined.value === 'boolean';
  }
  return defined.kind === 'ref' && /(^|\.)boolean$/i.test(defined.name);
};

/** Whether the node holds a list: the option may be repeated. */
const isManyNode = (node: TypeNode): boolean => {
  const defined = definedOf(node);
  return (
    defined.kind === 'array' ||
    defined.kind === 'tuple' ||
    (defined.kind === 'ref' && /(^|\.)(List|Array|Set)$/.test(defined.name))
  );
};

/** `dryRun` → `dry-run`. */
const kebabOf = (field: string): string =>
  field.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/** `dry-run` → `dryRun`. */
const camelOf = (flag: string): string =>
  flag.replaceAll(/-([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());

/** The field a path of the DTO's problems names: `$.batch` → `batch`, `$.tags[1]` → `tags`. */
const fieldOfPath = (problemPath: unknown): string | undefined =>
  typeof problemPath === 'string' ? /^\$\.([A-Za-z_$][\w$]*)/.exec(problemPath)?.[1] : undefined;

class CommandsImpl implements Commands {
  private readonly _entries = new Map<string, Entry>();
  private readonly _classes = new WeakSet<AnyClass>();
  /** The container of the last start: the one its run creates the command from. */
  private _container: Container | undefined;
  private _view: CommandsLeyyo | undefined;

  get $leyyo(): CommandsLeyyo {
    this._view ??= {
      prepare: (container) => this._prepare(container),
    };
    return this._view;
  }

  list(): readonly CommandInfo[] {
    return [...this._entries.values()];
  }

  find(name: string): CommandInfo | undefined {
    return this._entries.get(name);
  }

  parse(name: string, args: readonly string[]): CommandInput {
    const entry = this._entryOf(name);
    const raw: Record<string, unknown> = {};
    const rest: string[] = [];
    const fail = (reason: string): never => {
      throw new CommandUsageError(name, reason, this.usage(name));
    };
    const put = (option: CommandOptionInfo, value: unknown): void => {
      const known = raw[option.field];
      if (option.isMany || known !== undefined) {
        raw[option.field] = [
          ...(Array.isArray(known) ? (known as unknown[]) : known === undefined ? [] : [known]),
          value,
        ];
      } else {
        raw[option.field] = value;
      }
    };
    for (let index = 0; index < args.length; index++) {
      const arg = args[index] ?? '';
      if (arg === '--') {
        rest.push(...args.slice(index + 1));
        break;
      }
      if (!arg.startsWith('-') || arg === '-') {
        rest.push(arg);
        continue;
      }
      if (!arg.startsWith('--')) {
        fail(`Unknown option ${arg}; options are written whole: --name value`);
      }
      const equals = arg.indexOf('=');
      const flag = equals < 0 ? arg.slice(2) : arg.slice(2, equals);
      const inline = equals < 0 ? undefined : arg.slice(equals + 1);
      const option = entry.fields.get(camelOf(flag));
      if (option === undefined) {
        const negated = flag.startsWith('no-')
          ? entry.fields.get(camelOf(flag.slice(3)))
          : undefined;
        if (negated?.isFlag === true && inline === undefined) {
          put(negated, false);
          continue;
        }
        fail(
          entry.fields.size === 0
            ? `Unknown option --${flag}; ${name} takes no options`
            : `Unknown option --${flag}`,
        );
        continue;
      }
      if (inline !== undefined) {
        put(option, inline);
        continue;
      }
      const next = args[index + 1];
      if (option.isFlag) {
        // `--dry-run false` is read too; any other word after a flag is an argument.
        if (next === 'true' || next === 'false') {
          put(option, next === 'true');
          index++;
        } else {
          put(option, true);
        }
        continue;
      }
      if (next === undefined || next === '--' || (next.startsWith('--') && next.length > 2)) {
        fail(`Option --${flag} needs a value`);
        continue;
      }
      put(option, next);
      index++;
    }
    if (entry.dto === undefined) {
      return { options: undefined, args: rest };
    }
    try {
      // Text of the command line: read leniently, as the query of a request is.
      return { options: parseInput(raw, entry.dto, { extra: 'reject' }), args: rest };
    } catch (e) {
      if (!(e instanceof ValidationError)) {
        throw e;
      }
      const problems = e.items.map((item) => {
        const field = fieldOfPath(item.params['path']);
        const option = field === undefined ? undefined : entry.fields.get(field);
        const isMissing = option !== undefined && raw[option.field] === undefined;
        return option === undefined
          ? item.message
          : isMissing
            ? `Option ${option.flag} is required`
            : `Option ${option.flag}: ${item.message}`;
      });
      throw CommandUsageError.from(e, {
        command: name,
        reason: [...new Set(problems)].join('\n'),
        usage: this.usage(name),
      });
    }
  }

  usage(name?: string): string {
    const program = this._program();
    if (name === undefined) {
      const others = tasks.list().filter((t) => t.isCommand !== true);
      const rows = [
        ...this.list().map((c) => [c.name, c.description] as const),
        ...others.map((t) => [t.name, t.description] as const),
      ];
      const width = Math.max(4, ...rows.map(([n]) => n.length));
      return [
        `Usage: ${program} <command> [options]`,
        '',
        'Commands:',
        ...rows.map(([n, d]) => `  ${n.padEnd(width)}  ${d}`),
        '',
        `${program} <command> --help shows the options of a command; without a command the application starts.`,
      ].join('\n');
    }
    const entry = this._entryOf(name);
    const rows = [
      ...entry.options.map((o) => {
        const notes = [
          ...(o.description === undefined ? [] : [o.description]),
          ...(o.isRequired ? ['(required)'] : []),
          ...(o.initial === undefined ? [] : [`(default: ${JSON.stringify(o.initial)})`]),
          ...(o.isMany ? ['(may be repeated)'] : []),
        ];
        return [o.isFlag ? o.flag : `${o.flag} <${o.type}>`, notes.join(' ')] as const;
      }),
      ['--help', 'Shows this help'] as const,
    ];
    const width = Math.max(...rows.map(([n]) => n.length));
    return [
      `Usage: ${program} ${entry.name}${entry.options.length === 0 ? '' : ' [options]'} [args...]`,
      '',
      entry.description,
      '',
      'Options:',
      ...rows.map(([n, d]) => `  ${n.padEnd(width)}  ${d}`.trimEnd()),
    ].join('\n');
  }

  $testReset(): void {
    this._container = undefined;
  }

  /** How the process was started, for the usage line: `node dist/main.js`. */
  private _program(): string {
    const script = process.argv[1];
    if (script === undefined) {
      return 'node main.js';
    }
    const relative = path.relative(process.cwd(), script);
    return `node ${relative === '' || relative.startsWith('..') ? script : relative}`;
  }

  private _entryOf(name: string): Entry {
    const entry = this._entries.get(name);
    if (entry === undefined) {
      throw new DeveloperError('leyyo.core.command.unknown', `Unknown command: ${name}`, {
        command: name,
        known: [...this._entries.keys()],
        hint: 'A command is a class of @Command that the start registered: one the entry of the application imports.',
        fix: `Import the file of the command ${name} from main.ts and start the application (lifecycle.start()) before asking for it; check the name for a typo.`,
      });
    }
    return entry;
  }

  private _prepare(container: Container): boolean {
    this._container = container;
    for (const cls of container.classesBy(commandDef)) {
      if (!this._classes.has(cls)) {
        this._register(cls);
        this._classes.add(cls);
      }
    }
    const request = tasks.requested;
    if (request === undefined) {
      return false;
    }
    if (request.name === 'help') {
      const [name] = request.args;
      if (name !== undefined && !this._entries.has(name)) {
        throw new CommandUsageError(name, `Unknown command: ${name}`, this.usage());
      }
      process.stdout.write(`${this.usage(name)}\n`);
      return true;
    }
    const entry = this._entries.get(request.name);
    if (entry === undefined) {
      if (request.isArgv === true && tasks.find(request.name) === undefined) {
        throw new CommandUsageError(request.name, `Unknown command: ${request.name}`, this.usage());
      }
      return false;
    }
    const end = request.args.indexOf('--');
    if ((end < 0 ? request.args : request.args.slice(0, end)).some((a) => HELP.includes(a))) {
      process.stdout.write(`${this.usage(entry.name)}\n`);
      return true;
    }
    this.parse(entry.name, request.args);
    return false;
  }

  /** Registers the class as a command and as a task. */
  private _register(cls: AnyClass): void {
    const [entry] = globalRegistry.decoratorsOf(cls, { def: commandDef });
    const options = entry?.options as CommandOptions | undefined;
    if (options === undefined) {
      return;
    }
    const { name } = options;
    const where = { command: name, class: cls.name, file: classSources.fileOf(cls) };
    if (typeof (cls.prototype as { run?: unknown }).run !== 'function') {
      throw new DeveloperError(
        'leyyo.core.command.no-run',
        `The command ${name} (${cls.name}) has no run method`,
        {
          ...where,
          hint: 'The start runs a command by calling run(options, args) of its instance, which the container creates.',
          fix: `Add it to ${cls.name}: async run(options: ${options.options?.name ?? 'undefined'}, args: readonly string[]): Promise<void> { ... } (implements CommandHandler).`,
        },
      );
    }
    const dto = options.options as AnyClass | undefined;
    if (dto !== undefined && (typeof dto !== 'function' || !isDto(dto))) {
      throw new DeveloperError(
        'leyyo.core.command.invalid-options',
        `The options of the command ${name} (${cls.name}) are no DTO class`,
        {
          ...where,
          hint: 'The arguments of a command are cast and validated through a DTO, a class whose fields carry @Field: each field is an option (--dry-run for dryRun).',
          fix: `Give ${cls.name} a DTO class: @Dto() class ${cls.name.replace(/Command$/, '')}Options { @Field('leyyo.core.PlainText') file!: string; } and @Command({ ..., options: ${cls.name.replace(/Command$/, '')}Options }); leave options out for a command without any.`,
        },
      );
    }
    const known = this._entries.get(name);
    if (known !== undefined) {
      throw new DeveloperError(
        'leyyo.core.command.duplicate',
        `Two commands are named ${name}: ${known.target.name} and ${cls.name}`,
        {
          ...where,
          classes: [known.target.name, cls.name],
          hint: 'The command line selects a command by its name; two classes of one name would leave it unclear which runs.',
          fix: `Give ${known.target.name} or ${cls.name} another name in @Command({ name }).`,
        },
      );
    }
    const infos = dto === undefined ? [] : this._optionsOf(dto, options.help ?? {});
    const unknownHelp = Object.keys(options.help ?? {}).filter(
      (field) => !infos.some((o) => o.field === field),
    );
    if (unknownHelp.length > 0) {
      throw new DeveloperError(
        'leyyo.core.command.unknown-help',
        `help of the command ${name} names no option: ${unknownHelp.join(', ')}`,
        {
          ...where,
          fields: unknownHelp,
          known: infos.map((o) => o.field),
          hint: 'help of @Command gives one sentence per option, by the field name of the options DTO; a name that is no field is a typo or a field that was renamed.',
          fix: `Key help by the fields of the DTO (${infos.map((o) => o.field).join(', ') || 'none'}), or remove ${unknownHelp.join(', ')}.`,
        },
      );
    }
    tasks.define({
      name,
      description: options.description,
      isCommand: true,
      run: (args, signal) => this._run(name, cls, args, signal),
    });
    this._entries.set(name, {
      name,
      description: options.description,
      target: cls,
      options: infos,
      dto,
      fields: new Map(infos.map((o) => [o.field, o])),
    });
  }

  /** Runs the command: its instance from the container of the start, its arguments parsed. */
  private async _run(
    name: string,
    cls: AnyClass,
    args: readonly string[],
    signal: AbortSignal,
  ): Promise<void> {
    const input = this.parse(name, args);
    if (this._container === undefined) {
      throw new DeveloperError(
        'leyyo.core.command.not-started',
        `The command ${name} ran outside a start`,
        {
          command: name,
          hint: 'A command is created by the container of the application, which the start hands over; its task was run by hand, before any start.',
          fix: 'Run it through the start: node dist/main.js <command>, leyyo run <command>, or tasks.$testRequest(name, args) before lifecycle.start() in a test.',
        },
      );
    }
    const instance = this._container.get(cls as AbstractType<CommandHandler<unknown>>);
    await instance.run(input.options, input.args, signal);
  }

  /** The options of a DTO: which are required and what the others default to, asked of the DTO itself. */
  private _optionsOf(
    dto: AnyClass,
    help: Readonly<Record<string, string>>,
  ): readonly CommandOptionInfo[] {
    const specs = fieldsOf(dto).filter((f) => !f.serverSet);
    let defaults: Readonly<Record<string, unknown>> = {};
    const required = new Set<string>();
    try {
      // No option given: what passes is optional, and what it holds then is its default.
      defaults = parseInput<Record<string, unknown>>({}, dto, { extra: 'reject' });
    } catch (e) {
      if (!(e instanceof ValidationError)) {
        throw e;
      }
      for (const item of e.items) {
        const field = fieldOfPath(item.params['path']);
        if (field !== undefined) {
          required.add(field);
        }
      }
      defaults = Object.fromEntries(
        specs.filter((f) => !required.has(f.name)).map((f) => [f.name, this._defaultOf(dto, f)]),
      );
    }
    return specs.map((f) => ({
      field: f.name,
      flag: `--${kebabOf(f.name)}`,
      type: formatType(definedOf(f.node)),
      isFlag: isFlagNode(f.node),
      isMany: isManyNode(f.node),
      isRequired: required.has(f.name),
      initial: required.has(f.name) ? undefined : defaults[f.name],
      description: help[f.name],
    }));
  }

  /**
   * The value a field has when it is left out, where the whole DTO could not be asked (another
   * option is required): what its default pipes give (`Integer<{ default: 10 }>`), else what its
   * type alone gives; `undefined` without one.
   */
  private _defaultOf(dto: AnyClass, field: FieldSpec): unknown {
    try {
      let value: unknown;
      for (const [mode, pipes] of field.pipes) {
        value = runPipes(
          value,
          pipes.filter((p) => p.spec.isDefault === true && p.scope === 'self'),
          mode,
          { owner: dto, name: field.name, node: field.node },
        );
      }
      return value ?? parseInput(undefined, field.node);
    } catch {
      return undefined;
    }
  }
}

/** The commands of the application's command line. */
export const commands: Commands = new CommandsImpl();

testResets.register('leyyo.core.commands', () => {
  commands.$testReset();
});
