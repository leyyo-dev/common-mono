import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  Command,
  commands,
  CommandUsageError,
  DeveloperError,
  Dto,
  Field,
  Fqn,
  inject,
  Injectable,
  OnBootstrap,
  OnShutdown,
  tasks,
  testResets,
  ValidationError,
  type CommandHandler,
} from '@leyyo/core';
import { testMatch, testTool } from '@leyyo/core/testing';

afterEach(async () => {
  vi.restoreAllMocks();
  await testResets.$testRun();
});

/** The arguments of the process for the test, after `node main.js`. */
const argv = (...args: string[]): void => {
  const before = process.argv;
  process.argv = ['node', '/app/dist/main.js', ...args];
  onTestFinished(() => {
    process.argv = before;
  });
};

/** What a start wrote and how it exited, with `process.exit` and the streams stubbed. */
const recording = (): { out: string[]; err: string[]; exits: number[] } => {
  const seen = { out: [] as string[], err: [] as string[], exits: [] as number[] };
  vi.spyOn(process.stdout, 'write').mockImplementation((text) => {
    seen.out.push(String(text));
    return true;
  });
  vi.spyOn(process.stderr, 'write').mockImplementation((text) => {
    seen.err.push(String(text));
    return true;
  });
  vi.spyOn(process, 'exit').mockImplementation((code) => {
    seen.exits.push(Number(code));
    return undefined as never;
  });
  return seen;
};

@Fqn('commands-test.ImportUsersOptions')
@Dto()
class ImportUsersOptions {
  @Field('leyyo.core.PlainText')
  file!: string;
  @Field('leyyo.core.Integer<{ min: 1, default: 100 }>')
  batchSize!: number;
  @Field('boolean | undefined')
  dryRun?: boolean;
  @Field('leyyo.core.PlainText[] | undefined')
  tags?: string[];
}

const runs: { options: ImportUsersOptions; args: readonly string[]; store: string }[] = [];
const steps: string[] = [];

@Injectable()
class UserStore {
  readonly name = 'users';
  @OnBootstrap()
  open(): void {
    steps.push('bootstrap');
  }
  @OnShutdown()
  close(): void {
    steps.push('shutdown');
  }
}

@Command({
  name: 'import-users',
  description: 'Imports users from a CSV file',
  options: ImportUsersOptions,
  help: { file: 'The CSV file to read', dryRun: 'Changes nothing' },
})
class ImportUsersCommand implements CommandHandler<ImportUsersOptions> {
  private readonly _store = inject(UserStore);
  run(options: ImportUsersOptions, args: readonly string[]): void {
    steps.push('run');
    runs.push({ options, args, store: this._store.name });
  }
}

@Command({ name: 'commands-test.ping', description: 'Answers' })
class PingCommand implements CommandHandler {
  run(): void {
    steps.push('ping');
  }
}

const CLASSES = [UserStore, ImportUsersCommand, PingCommand];

afterEach(() => {
  runs.length = 0;
  steps.length = 0;
});

/** The error a start fails with. */
const failureOf = async (work: () => Promise<unknown>): Promise<unknown> => {
  try {
    await work();
  } catch (e) {
    return e;
  }
  return undefined;
};

const codeOf = (error: unknown): string | undefined =>
  error instanceof DeveloperError ? error.code : undefined;

describe('commands', () => {
  test('[common-t2038] the first argument of the process runs a command: the bootstrap stage, the options cast through its DTO, the shutdown', async () => {
    argv(
      'import-users',
      '--file',
      'users.csv',
      '--batch-size=20',
      '--dry-run',
      'first',
      '--tags',
      'new',
      '--tags',
      'paid',
      '--',
      '--not-an-option',
    );
    const seen = recording();
    const lifecycle = testTool.lifecycle(CLASSES);
    await lifecycle.start();
    testMatch.same(steps, ['bootstrap', 'run', 'shutdown']);
    testMatch.like(runs, [
      {
        options: { file: 'users.csv', batchSize: 20, dryRun: true, tags: ['new', 'paid'] },
        args: ['first', '--not-an-option'],
        // Created by the container, without @Injectable: its inject() reads resolve.
        store: 'users',
      },
    ]);
    assert.ok(runs[0]?.options instanceof ImportUsersOptions);
    assert.equal(lifecycle.state, 'shutdown');
    testMatch.same(seen.exits, [0]);
    testMatch.same(seen.err, []);
    // A command is a task: listed with the others, created as a `command`.
    assert.equal(tasks.find('import-users')?.isCommand, true);
    testMatch.like(commands.find('import-users'), {
      description: 'Imports users from a CSV file',
      target: ImportUsersCommand,
    });
  });

  test('[common-t2039] a default fills an option left out; LEYYO_TASK wins over the arguments', async () => {
    // The request of `leyyo run` (LEYYO_TASK), while the arguments name another command.
    argv('commands-test.ping');
    tasks.$testRequest('import-users', ['--file', 'a.csv']);
    await testTool.lifecycle(CLASSES).start();
    testMatch.same(steps, ['bootstrap', 'run', 'shutdown']);
    testMatch.like(runs[0]?.options, { file: 'a.csv', batchSize: 100, dryRun: undefined });
    testMatch.same(runs[0]?.args, []);
    // An argument that starts with `-` is the application's own: a normal start.
    await testResets.$testRun();
    argv('--port', '3000');
    assert.equal(tasks.requested, undefined);
    assert.equal(tasks.isTask, false);
    argv('commands-test.ping');
    testMatch.like(tasks.requested, { name: 'commands-test.ping', args: [], isArgv: true });
  });

  test('[common-t2040] options the DTO refuses are a usage error before anything opens: stderr, exit code 2', async () => {
    argv('import-users', '--batch-size', 'many');
    const seen = recording();
    const lifecycle = testTool.lifecycle(CLASSES);
    const error = await failureOf(() => lifecycle.start());
    assert.ok(error instanceof CommandUsageError);
    assert.ok(error.$causes[0] instanceof ValidationError);
    assert.equal(error.params['command'], 'import-users');
    assert.match(error.message, /Option --file is required/);
    assert.match(error.message, /Option --batch-size: /);
    testMatch.same(steps, []);
    testMatch.same(seen.exits, [CommandUsageError.exitCode]);
    assert.equal(CommandUsageError.exitCode, 2);
    assert.match(seen.err.join(''), /Option --file is required[\s\S]*Usage: node .*import-users/);
    testMatch.same(seen.out, []);
    assert.equal(lifecycle.state, 'failed');
  });

  test('[common-t2041] an unknown command is a usage error that lists the commands', async () => {
    argv('import-user');
    const seen = recording();
    const error = await failureOf(() => testTool.lifecycle(CLASSES).start());
    assert.ok(error instanceof CommandUsageError);
    assert.equal(error.message, 'Unknown command: import-user');
    assert.match(error.usage, /Commands:\n {2}import-users\s+Imports users from a CSV file/);
    testMatch.same(seen.exits, [2]);
    testMatch.same(steps, []);
    // Asked by LEYYO_TASK it stays the developer error of an unknown task.
    await testResets.$testRun();
    tasks.$testRequest('import-user');
    assert.equal(
      codeOf(await failureOf(() => testTool.lifecycle(CLASSES).start())),
      'leyyo.core.task.unknown',
    );
  });

  test('[common-t2042] --help lists the commands, and the options of one from its DTO, without starting', async () => {
    argv('--help');
    const seen = recording();
    const lifecycle = testTool.lifecycle(CLASSES);
    await lifecycle.start();
    const listed = seen.out.join('');
    assert.match(listed, /^Usage: node \/app\/dist\/main\.js <command> \[options\]/);
    assert.match(listed, / {2}import-users\s+Imports users from a CSV file\n/);
    assert.match(listed, / {2}commands-test\.ping\s+Answers\n/);
    testMatch.same(seen.exits, [0]);
    testMatch.same(steps, []);
    assert.equal(lifecycle.state, 'shutdown');

    seen.out.length = 0;
    argv('import-users', '--file', 'a.csv', '--help');
    await testTool.lifecycle(CLASSES).start();
    const shown = seen.out.join('');
    assert.match(
      shown,
      /^Usage: node \/app\/dist\/main\.js import-users \[options\] \[args\.\.\.\]/,
    );
    assert.match(shown, /--file <leyyo\.core\.PlainText>\s+The CSV file to read \(required\)\n/);
    assert.match(shown, /--batch-size <leyyo\.core\.Integer>\s+\(default: 100\)\n/);
    assert.match(shown, / {2}--dry-run\s+Changes nothing\n/);
    assert.match(shown, /--tags <leyyo\.core\.PlainText\[\]>\s+\(may be repeated\)\n/);
    testMatch.same(steps, []);
    // `help <command>` is the same; of an unknown command a usage error.
    assert.equal(commands.usage('import-users'), shown.trimEnd());
    argv('help', 'nothing');
    assert.ok(
      (await failureOf(() => testTool.lifecycle(CLASSES).start())) instanceof CommandUsageError,
    );
    testMatch.like(commands.find('import-users')?.options[1], {
      field: 'batchSize',
      flag: '--batch-size',
      isFlag: false,
      isMany: false,
      isRequired: false,
      initial: 100,
    });
  });

  test('[common-t2043] the arguments are split as command lines are written', () => {
    const optionsOf = (...args: string[]): unknown => commands.parse('import-users', args).options;
    testMatch.like(optionsOf('--file=a.csv', '--no-dry-run'), { file: 'a.csv', dryRun: false });
    testMatch.like(optionsOf('--file', 'a.csv', '--dry-run', 'false'), { dryRun: false });
    testMatch.like(optionsOf('--file', 'a=b.csv', '--tags', 'one'), {
      file: 'a=b.csv',
      tags: ['one'],
    });
    // A word after a flag is an argument, not its value.
    testMatch.same(commands.parse('import-users', ['--file', 'a.csv', '--dry-run', 'now']).args, [
      'now',
    ]);
    const reasonOf = (name: string, ...args: string[]): unknown => {
      try {
        commands.parse(name, args);
      } catch (e) {
        return e instanceof CommandUsageError ? e.message : e;
      }
      return undefined;
    };
    assert.equal(reasonOf('import-users', '--file'), 'Option --file needs a value');
    assert.equal(reasonOf('import-users', '--file', '--dry-run'), 'Option --file needs a value');
    assert.equal(reasonOf('import-users', '--file', 'a', '--nope'), 'Unknown option --nope');
    assert.match(String(reasonOf('import-users', '-f', 'a')), /^Unknown option -f/);
    // Given twice, an option that holds one value does not pass its DTO.
    assert.match(
      String(reasonOf('import-users', '--file', 'a', '--file', 'b')),
      /^Option --file: /,
    );
    // A command without a DTO takes arguments only.
    testMatch.same(commands.parse('commands-test.ping', ['a', 'b']), {
      options: undefined,
      args: ['a', 'b'],
    });
    assert.equal(
      reasonOf('commands-test.ping', '--fast'),
      'Unknown option --fast; commands-test.ping takes no options',
    );
    assert.equal(codeOf(reasonOf('commands-test.missing')), 'leyyo.core.command.unknown');
  });

  test('[common-t2044] a command that throws fails the run after the shutdown, with exit code 1', async () => {
    @Command({ name: 'commands-test.fails', description: 'Fails' })
    class FailsCommand implements CommandHandler {
      run(): Promise<void> {
        return Promise.reject(new DeveloperError('commands-test.broken'));
      }
    }
    argv('commands-test.fails');
    const seen = recording();
    const lifecycle = testTool.lifecycle([UserStore, FailsCommand]);
    assert.equal(codeOf(await failureOf(() => lifecycle.start())), 'commands-test.broken');
    testMatch.same(steps, ['bootstrap', 'shutdown']);
    testMatch.same(seen.exits, [1]);
    assert.equal(lifecycle.state, 'failed');
  });

  test('[common-t2045] a command class that cannot run is a developer error of the start', async () => {
    assert.throws(
      () => Command({ name: 'Import Users', description: 'Bad name' }),
      (e: unknown) => codeOf(e) === 'leyyo.core.command.invalid',
    );
    assert.throws(
      () => Command({ name: 'commands-test.silent', description: ' ' }),
      (e: unknown) => codeOf(e) === 'leyyo.core.command.invalid',
    );
    const startOf = (cls: abstract new () => object): Promise<unknown> =>
      failureOf(() => testTool.lifecycle([cls]).start());

    @Command({ name: 'commands-test.no-run', description: 'No run' })
    class NoRunCommand {}
    assert.equal(codeOf(await startOf(NoRunCommand)), 'leyyo.core.command.no-run');

    class Plain {
      readonly file = 'a.csv';
    }
    @Command({ name: 'commands-test.no-dto', description: 'No DTO', options: Plain })
    class NoDtoCommand implements CommandHandler {
      run(): void {
        steps.push('never');
      }
    }
    assert.equal(codeOf(await startOf(NoDtoCommand)), 'leyyo.core.command.invalid-options');

    @Command({ name: 'import-users', description: 'Again' })
    class SecondImportCommand implements CommandHandler {
      run(): void {
        steps.push('never');
      }
    }
    await testTool.lifecycle(CLASSES).start();
    const duplicate = await startOf(SecondImportCommand);
    assert.equal(codeOf(duplicate), 'leyyo.core.command.duplicate');
    testMatch.like((duplicate as DeveloperError).params, {
      classes: ['ImportUsersCommand', 'SecondImportCommand'],
    });

    @Command({
      name: 'commands-test.bad-help',
      description: 'Help of a field it has not',
      options: ImportUsersOptions,
      help: { fiel: 'A typo' },
    })
    class BadHelpCommand implements CommandHandler {
      run(): void {
        steps.push('never');
      }
    }
    assert.equal(codeOf(await startOf(BadHelpCommand)), 'leyyo.core.command.unknown-help');

    // `list` and `help` are answered by the start itself.
    @Command({ name: 'help', description: 'Taken' })
    class HelpCommand implements CommandHandler {
      run(): void {
        steps.push('never');
      }
    }
    assert.equal(codeOf(await startOf(HelpCommand)), 'leyyo.core.task.invalid-name');
  });
});
