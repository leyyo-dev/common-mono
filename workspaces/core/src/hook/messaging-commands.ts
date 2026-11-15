import { systemInfo } from '../config/system.ts';
import { testResets } from '../registry/test-resets.ts';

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

/** What a package that brings the reader commands (the messaging area of a hub package) uses. */
export interface MessagingCommandToolLeyyo {
  /** Calls `listener` for every area registered so far and for each one registered later. */
  onRegister(listener: (area: string, control: MessagingReaderControl) => void): void;
  /** Keeps the pause and pauses the readers it names, when it is for this service and pod. */
  pause(area: string, command: MessagingReaderCommand): Promise<void>;
  /** Lifts the pauses it covers and resumes the readers, when it is for this service and pod. */
  resume(area: string, command: MessagingReaderCommand): Promise<void>;
}

/**
 * The reader commands of the messaging areas: their bases register how they pause and resume
 * their readers and ask whether a pause holds; a package brings the commands (the messaging area
 * of `@leyyo/app-hub`). Without one nothing is ever paused.
 */
export interface MessagingCommandTool {
  /** Registers how an area pauses and resumes its readers; its base does it once. */
  register(area: string, control: MessagingReaderControl): void;
  /** Whether the reader is named by the command (its service and pod are checked too). */
  matches(command: MessagingReaderCommand, reader: MessagingReaderKey): boolean;
  /** The pause that holds the reader, when one does; a base asks it when a reader starts. */
  pauseOf(area: string, reader: MessagingReaderKey): MessagingReaderCommand | undefined;
  /**
   * Members only leyyo packages use.
   * @internal
   */
  readonly $leyyo: MessagingCommandToolLeyyo;
  /** Forgets the pauses. Only for tests. */
  $testReset(): void;
}

class MessagingCommandToolImpl implements MessagingCommandTool {
  private readonly _paused = new Map<string, MessagingReaderCommand[]>();
  private readonly _controls = new Map<string, MessagingReaderControl>();
  private readonly _listeners: ((area: string, control: MessagingReaderControl) => void)[] = [];

  readonly $leyyo: MessagingCommandToolLeyyo = {
    onRegister: (listener) => {
      this._listeners.push(listener);
      for (const [area, control] of this._controls) {
        listener(area, control);
      }
    },
    pause: async (area, command) => {
      const control = this._controls.get(area);
      if (control === undefined || !this._isForMe(command)) {
        return;
      }
      // A pause sent again (a control plane that repeats its commands) replaces the one it
      // repeats, so the list holds one pause per reader it names and never grows with repeats.
      const same = (p: MessagingReaderCommand): boolean =>
        p.source === command.source && p.target === command.target && p.group === command.group;
      const paused = (this._paused.get(area) ?? []).filter((p) => !same(p));
      paused.push(command);
      this._paused.set(area, paused);
      await control.pause(command);
    },
    resume: async (area, command) => {
      const control = this._controls.get(area);
      if (control === undefined || !this._isForMe(command)) {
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
    },
  };

  register(area: string, control: MessagingReaderControl): void {
    this._controls.set(area, control);
    for (const listener of this._listeners) {
      listener(area, control);
    }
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
}

/** The reader commands of the messaging areas (`docs/hooks.md`, section 7.4). */
export const messagingCommandTool: MessagingCommandTool = new MessagingCommandToolImpl();

// Back to the start in a test: testResets.$testRun().
testResets.register('leyyo.core.messaging-command-tool', () => {
  messagingCommandTool.$testReset();
});
