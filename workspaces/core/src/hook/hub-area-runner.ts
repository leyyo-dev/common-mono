import { BaseError } from '../errors/base.error.ts';
import { systemInfo } from '../config/system.ts';
import { logger } from '../log/logger.ts';
import type { HookTransport } from './hook-transport.ts';
import type { HubArea, HubChannel, HubResync } from './hub-area.ts';
import { hubCallGuard } from './hub-call-guard.ts';
import { HubRetry } from './hub-retry.ts';
import type { HubSignatureGate } from './hub-signature-gate.ts';
import { hubSigning } from './hub-signing.ts';

const log = logger.named('leyyo.core.Hub');

/** What became of a state asked for: `left` when it was not applied, or the hub stopped. */
type StateAnswer = 'applied' | 'left' | 'unreachable';

/** A step of an area that failed, tried again in the background; answers the steps still left. */
type FailedStep = () => Promise<readonly FailedStep[]>;

/**
 * Runs the areas of the hub on their transports: listens to their downstream channels, takes their
 * state and sends their declarations up at start, tries what failed of these again in the
 * background, and stops listening at stop.
 * @internal
 */
export class HubAreaRunner {
  private _stops: (() => Promise<void>)[] = [];
  /** Counts the starts and stops; a consume that resolves after a stop is stopped at once. */
  private _generation = 0;
  /** The channels, states and declarations that failed, tried again in the background. */
  private _failed: FailedStep[] = [];
  private readonly _retry = new HubRetry(() => {
    void this._retryFailed();
  });

  constructor(private readonly _gate: HubSignatureGate) {}

  /** Starts every area that has a transport; what fails is tried again later. */
  async start(
    areas: Iterable<HubArea>,
    transportOf: (area: string) => HookTransport | undefined,
  ): Promise<void> {
    this._generation += 1;
    const generation = this._generation;
    const failed: FailedStep[] = [];
    for (const area of areas) {
      const transport = transportOf(area.name);
      if (transport !== undefined) {
        failed.push(...(await this._startArea(transport, area, generation)));
      }
    }
    if (generation !== this._generation) {
      return;
    }
    this._failed.push(...failed);
    if (this._failed.length > 0) {
      this._retry.schedule();
    }
  }

  /** Declares an area again; what fails is tried again later. */
  async redeclare(transport: HookTransport, area: HubArea): Promise<void> {
    const generation = this._generation;
    if (!(await this._declareArea(transport, area, 'warn')) && generation === this._generation) {
      this._failed.push(this._declareLater(transport, area));
      this._retry.schedule();
    }
  }

  /** Takes the state of an area again, now; answers whether it was applied. */
  async refresh(transport: HookTransport, area: HubArea): Promise<boolean> {
    return (
      area.resync !== undefined &&
      (await this._askState(transport, area, area.resync, 'debug')) === 'applied'
    );
  }

  /** Tells the areas that have a transport that the hub stops (`HubArea.halt`). */
  haltAreas(
    areas: Iterable<HubArea>,
    transportOf: (area: string) => HookTransport | undefined,
  ): void {
    for (const area of areas) {
      if (area.halt === undefined || transportOf(area.name) === undefined) {
        continue;
      }
      try {
        area.halt();
      } catch (e) {
        log.warn('a hub area could not be halted', BaseError.cast(e), { area: area.name });
      }
    }
  }

  /** Drops the background tries; what is listened to stays until `close`. */
  halt(): void {
    this._generation += 1;
    this._failed = [];
    this._retry.clear();
  }

  /** Stops listening to every channel; a stop that fails is logged. */
  async close(): Promise<void> {
    const stops = this._stops.splice(0);
    await Promise.all(
      stops.map(async (stop) => {
        try {
          await stop();
        } catch (e) {
          log.warn('a hub channel could not be stopped', BaseError.cast(e));
        }
      }),
    );
  }

  /** Forgets the channels listened to and the background tries, without stopping them. */
  reset(): void {
    this._stops = [];
    this.halt();
  }

  /**
   * Consumes a downstream channel; a failure is logged and the channel is kept for the background
   * tries.
   * @returns Whether it is consumed (or the hub stopped meanwhile, so it needs nothing more).
   */
  private async _listen(
    transport: HookTransport,
    area: HubArea,
    channel: HubChannel,
  ): Promise<boolean> {
    const generation = this._generation;
    const params = { step: 'consume', area: area.name, channel: channel.channel };
    try {
      const consumed = transport.consume(
        channel.channel,
        async (data) => {
          try {
            const opened = await this._gate.open(area, channel.channel, data, channel.mode);
            if (!opened.ok) {
              return;
            }
            await channel.apply(opened.data);
          } catch (e) {
            log.error('a hub item could not be applied', BaseError.cast(e), {
              channel: channel.channel,
            });
          }
        },
        { mode: channel.mode },
      );
      // A consume that answers after its time limit is stopped: the background tries consume the
      // channel again, and two consumers would apply every item twice.
      const stop = await hubCallGuard.bounded(consumed, params, (late) => {
        hubCallGuard.stopLate(late, params);
      });
      if (generation === this._generation) {
        this._stops.push(stop);
      } else {
        // The hub stopped while the consume was on its way: nobody would stop it later.
        await stop().catch((e: unknown) => {
          log.warn('a hub channel could not be stopped', BaseError.cast(e), {
            channel: channel.channel,
          });
        });
      }
      return true;
    } catch (e) {
      log.warn('a hub channel could not be listened to', BaseError.cast(e), {
        channel: channel.channel,
      });
      return false;
    }
  }

  /** Tries what failed again; plans the next try for what still fails. */
  private async _retryFailed(): Promise<void> {
    const generation = this._generation;
    const failed = this._failed.splice(0);
    const left: FailedStep[] = [];
    for (const step of failed) {
      if (generation !== this._generation) {
        return;
      }
      left.push(...(await step()));
    }
    if (generation !== this._generation) {
      return;
    }
    this._failed.push(...left);
    if (this._failed.length === 0) {
      this._retry.clear();
    } else {
      this._retry.schedule();
    }
  }

  /**
   * Listens first, then takes the state, then declares, so nothing that comes down is missed. A
   * step that fails is tried again in the background (`_retryFailed`).
   */
  private async _startArea(
    transport: HookTransport,
    area: HubArea,
    generation: number,
  ): Promise<FailedStep[]> {
    const failed: FailedStep[] = [];
    for (const channel of area.channels ?? []) {
      if (channel.isOn?.() === false) {
        continue;
      }
      if (generation !== this._generation) {
        // The hub stopped meanwhile; nobody would stop what is listened to from here on.
        return [];
      }
      if (!(await this._listen(transport, area, channel))) {
        failed.push(this._listenLater(transport, area, channel));
      }
    }
    if (generation !== this._generation) {
      return [];
    }
    if (!(await this._takeState(transport, area, 'warn'))) {
      failed.push(this._takeStateLater(transport, area));
    }
    if (!(await this._declareArea(transport, area, 'warn'))) {
      failed.push(this._declareLater(transport, area));
    }
    return failed;
  }

  /**
   * Builds the declaration of an area and sends it.
   * @returns `false` when it could not be sent; one that cannot be built is logged, not tried again.
   */
  private async _declareArea(
    transport: HookTransport,
    area: HubArea,
    level: 'warn' | 'debug',
  ): Promise<boolean> {
    const generation = this._generation;
    let declaration: object | undefined;
    try {
      declaration = await area.declare?.();
    } catch (e) {
      log.warn('a hub declaration could not be built', BaseError.cast(e), { area: area.name });
    }
    return (
      declaration === undefined ||
      generation !== this._generation ||
      this._declare(transport, area, declaration, level)
    );
  }

  /** The state is taken again once the channel is listened to: what came down before was missed. */
  private _listenLater(transport: HookTransport, area: HubArea, channel: HubChannel): FailedStep {
    const step: FailedStep = async () => {
      if (!(await this._listen(transport, area, channel))) {
        return [step];
      }
      return this._takeStateLater(transport, area)();
    };
    return step;
  }

  private _takeStateLater(transport: HookTransport, area: HubArea): FailedStep {
    const step: FailedStep = async () =>
      (await this._takeState(transport, area, 'debug')) ? [] : [step];
    return step;
  }

  /** Built again at each try, so a late one never puts an old declaration over a newer. */
  private _declareLater(transport: HookTransport, area: HubArea): FailedStep {
    const step: FailedStep = async () =>
      (await this._declareArea(transport, area, 'debug')) ? [] : [step];
    return step;
  }

  /**
   * Asks for the state of an area that wants it and applies it.
   * @returns `false` when the hub did not answer; the pod runs with its own state until then. An
   * answer that is refused or cannot be applied is not asked for again: it would come the same.
   */
  private async _takeState(
    transport: HookTransport,
    area: HubArea,
    level: 'warn' | 'debug',
  ): Promise<boolean> {
    const resync = area.resync;
    if (resync?.isOn() !== true) {
      return true;
    }
    return (await this._askState(transport, area, resync, level)) !== 'unreachable';
  }

  /** Asks for the state and applies it; what fails is logged. */
  private async _askState(
    transport: HookTransport,
    area: HubArea,
    resync: HubResync,
    level: 'warn' | 'debug',
  ): Promise<StateAnswer> {
    const generation = this._generation;
    const params = { area: area.name, channel: resync.channel };
    let answer: unknown;
    try {
      answer = await hubCallGuard.bounded(
        transport.request(
          resync.channel,
          await hubSigning.signReport(resync.channel, resync.request()),
        ),
        { step: 'request', ...params },
      );
    } catch (e) {
      log[level](
        level === 'warn'
          ? 'the hub state could not be taken at start'
          : 'the hub state could not be taken again',
        BaseError.cast(e),
        params,
      );
      return 'unreachable';
    }
    if (generation !== this._generation) {
      return 'left';
    }
    try {
      const opened = await this._gate.open(area, resync.channel, answer);
      if (opened.ok) {
        await resync.apply(opened.data);
        return 'applied';
      }
    } catch (e) {
      log.warn('the hub state could not be applied', BaseError.cast(e), params);
    }
    return 'left';
  }

  /** Sends the declaration of an area up; `false` when the hub did not take it. */
  private async _declare(
    transport: HookTransport,
    area: HubArea,
    declaration: object,
    level: 'warn' | 'debug',
  ): Promise<boolean> {
    // The version of the service goes with every declaration (`docs/hooks.md`, section 6.5).
    const channel = `${area.name}.declared`;
    try {
      await hubCallGuard.bounded(
        transport.send(
          channel,
          await hubSigning.signReport(channel, {
            ...declaration,
            ...(systemInfo.version === undefined ? {} : { serviceVersion: systemInfo.version }),
          }),
        ),
        { step: 'send', area: area.name, channel },
      );
      return true;
    } catch (e) {
      log[level]('a hub declaration could not be sent', BaseError.cast(e), { area: area.name });
      return false;
    }
  }
}
