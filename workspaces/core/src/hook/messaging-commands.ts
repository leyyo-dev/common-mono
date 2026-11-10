import { Config } from '../config/decorators.ts';
import { config } from '../config/engine.ts';
import { systemInfo } from '../config/system.ts';
import { logger } from '../log/logger.ts';
import { Field } from '../pipeline/rules.ts';
import { testResets } from '../registry/test-resets.ts';
import { hub } from './hub.ts';

/**
 * `MESSAGING_COMMANDS`: the messaging areas whose readers take the commands of the hub
 * (`broker,queue`); none by default (`docs/hooks.md`, section 7.4).
 */
@Config('leyyo.core.MessagingConfig', { prefix: 'MESSAGING' })
export class MessagingConfig {
  @Field('List<text>') commands: string[] = [];
}

/**
 * A command for readers, sent down by the central application on `{area}.pause-reader` and
 * `{area}.resume-reader`: it names the readers by the fields of their endpoints; a field left out
 * matches every reader.
 */
export interface MessagingReaderCommand {
  /** The service; every service without it. */
  readonly service?: string;
  /** One pod of the service; every pod without it. */
  readonly pod?: string;
  /** The connection. */
  readonly source?: string;
  /** The topic, queue, channel or filter, as the endpoint reports it. */
  readonly target?: string;
  /** The logical group (`<service>.<purpose>`). */
  readonly group?: string;
  /** Why, in a few words; it goes up with the new state. */
  readonly reason?: string;
  /** Who sent it. */
  readonly by?: string;
}

/** What a reader is named by. */
export interface MessagingReaderKey {
  readonly source: string;
  readonly target: string;
  readonly group?: string;
}

/** What a messaging area does with the commands: its base pauses and resumes its readers. */
export interface MessagingReaderControl {
  /** Pauses the running readers the command names (`messagingCommandTool.matches`). */
  pause(command: MessagingReaderCommand): Promise<void> | void;
  /** Resumes the paused readers the command names that no other pause holds. */
  resume(command: MessagingReaderCommand): Promise<void> | void;
}

/** Takes the reader commands of the hub for the messaging areas. */
export interface MessagingCommandTool {
  /**
   * Registers the commands of an area on the hub: `{area}.pause-reader` and
   * `{area}.resume-reader` (every pod), and at start `{area}.paused-readers`, the pauses that hold
   * for the service. Nothing is listened to unless `MESSAGING_COMMANDS` lists the area.
   */
  register(area: string, control: MessagingReaderControl): void;
  /** Whether the reader is named by the command (its service and pod are checked too). */
  matches(command: MessagingReaderCommand, reader: MessagingReaderKey): boolean;
  /** The pause that holds the reader, when one does; a base asks it when a reader starts. */
  pauseOf(area: string, reader: MessagingReaderKey): MessagingReaderCommand | undefined;
  /** Forgets the pauses. Only for tests. */
  $testReset(): void;
}

const log = logger.named('leyyo.core.MessagingCommands');

/** The command, when it has the shape of one; `undefined` otherwise (it comes from outside). */
const commandOf = (data: unknown): MessagingReaderCommand | undefined => {
  if (typeof data !== 'object' || data === null) {
    return undefined;
  }
  const value = data as Readonly<Record<string, unknown>>;
  const fields = ['service', 'pod', 'source', 'target', 'group', 'reason', 'by'];
  return fields.every((f) => value[f] === undefined || typeof value[f] === 'string')
    ? value
    : undefined;
};

class MessagingCommandToolImpl implements MessagingCommandTool {
  private readonly _paused = new Map<string, MessagingReaderCommand[]>();

  register(area: string, control: MessagingReaderControl): void {
    const isOn = (): boolean => config.get(MessagingConfig).commands.includes(area);
    hub.area({
      name: `${area}-commands`,
      channels: [
        {
          channel: `${area}.pause-reader`,
          mode: 'broadcast',
          isOn,
          apply: (data) => this._pause(area, control, data),
        },
        {
          channel: `${area}.resume-reader`,
          mode: 'broadcast',
          isOn,
          apply: (data) => this._resume(area, control, data),
        },
      ],
      resync: {
        channel: `${area}.paused-readers`,
        isOn,
        request: () => ({
          ...(systemInfo.serviceName === undefined ? {} : { service: systemInfo.serviceName }),
          pod: systemInfo.hostname,
        }),
        apply: async (answer) => {
          const readers = (answer as { readers?: unknown } | undefined)?.readers;
          if (Array.isArray(readers)) {
            for (const reader of readers) {
              await this._pause(area, control, reader);
            }
          }
        },
      },
    });
  }

  matches(command: MessagingReaderCommand, reader: MessagingReaderKey): boolean {
    return (
      this._isForMe(command) &&
      (command.source === undefined || command.source === reader.source) &&
      (command.target === undefined || command.target === reader.target) &&
      (command.group === undefined || command.group === reader.group)
    );
  }

  pauseOf(area: string, reader: MessagingReaderKey): MessagingReaderCommand | undefined {
    return this._paused.get(area)?.find((p) => this.matches(p, reader));
  }

  $testReset(): void {
    this._paused.clear();
  }

  private _isForMe(command: MessagingReaderCommand): boolean {
    return (
      (command.service === undefined || command.service === systemInfo.serviceName) &&
      (command.pod === undefined || command.pod === systemInfo.hostname)
    );
  }

  private async _pause(
    area: string,
    control: MessagingReaderControl,
    data: unknown,
  ): Promise<void> {
    const command = commandOf(data);
    if (command === undefined) {
      log.warn('a reader command of the hub with a wrong shape is skipped', { area });
      return;
    }
    if (!this._isForMe(command)) {
      return;
    }
    const paused = this._paused.get(area) ?? [];
    paused.push(command);
    this._paused.set(area, paused);
    await control.pause(command);
  }

  private async _resume(
    area: string,
    control: MessagingReaderControl,
    data: unknown,
  ): Promise<void> {
    const command = commandOf(data);
    if (command === undefined) {
      log.warn('a reader command of the hub with a wrong shape is skipped', { area });
      return;
    }
    if (!this._isForMe(command)) {
      return;
    }
    // A resume lifts every pause it covers: each field it names is the same in the pause.
    const covers = (p: MessagingReaderCommand): boolean =>
      (['source', 'target', 'group'] as const).every(
        (f) => command[f] === undefined || command[f] === p[f],
      );
    this._paused.set(
      area,
      (this._paused.get(area) ?? []).filter((p) => !covers(p)),
    );
    await control.resume(command);
  }
}

/** Takes the reader commands of the hub for the messaging areas (`docs/hooks.md`, section 7.4). */
export const messagingCommandTool: MessagingCommandTool = new MessagingCommandToolImpl();

// Back to the start in a test: testResets.$testRun().
testResets.register('leyyo.core.messaging-command-tool', () => {
  messagingCommandTool.$testReset();
});
