import { systemInfo } from '../config/system.ts';
import { config } from '../config/engine.ts';
import { LogConfig } from '../config/log.config.ts';
import { hub } from '../hook/hub.ts';
import { testResets } from '../registry/test-resets.ts';
import { logger, type LevelPatch } from './logger.ts';

/** The levels the central application sets: a change, or the whole state at start. */
interface LevelsData {
  /** The service it is for; every service without it. */
  readonly service?: string;
  /** Raised by the central application with every change; an older one is skipped. */
  readonly version: number;
  readonly levels: LevelPatch;
  readonly reason?: string;
}

const log = logger.named('leyyo.core.LoggerHub');

/** The version of the levels applied last; -1 before any. */
let applied = -1;

/** The data, when it has the shape of levels; `undefined` otherwise (it comes from outside). */
const levelsOf = (data: unknown): LevelsData | undefined => {
  if (typeof data !== 'object' || data === null) {
    return undefined;
  }
  // It comes from outside: every field is checked, whatever the type says.
  const value = data as Readonly<Record<string, unknown>>;
  const { version, levels, service } = value;
  return typeof version === 'number' &&
    typeof levels === 'object' &&
    levels !== null &&
    (service === undefined || typeof service === 'string')
    ? (value as unknown as LevelsData)
    : undefined;
};

/** Whether the levels are for this service and newer than the ones applied. */
const isForMe = (levels: LevelsData): boolean =>
  (levels.service === undefined || levels.service === systemInfo.serviceName) &&
  levels.version > applied;

// The area of the logger on the hub (docs/hooks.md, section 6): it declares the names of its
// loggers, takes the levels the central application sets for them, and their state at start.
hub.area({
  name: 'logger',
  declare: () => ({ service: systemInfo.serviceName, loggers: logger.names() }),
  channels: [
    {
      channel: 'logger.levels-changed',
      mode: 'broadcast',
      apply: (data) => {
        const levels = levelsOf(data);
        if (levels === undefined) {
          log.warn('levels of the hub with a wrong shape are skipped');
          return;
        }
        if (!isForMe(levels)) {
          return;
        }
        applied = levels.version;
        logger.ota.setLevels(levels.levels, {
          actor: 'hub',
          ...(levels.reason === undefined ? {} : { reason: levels.reason }),
        });
      },
    },
  ],
  resync: {
    channel: 'logger.levels',
    isOn: () => config.get(LogConfig).shouldFetchOnStart,
    request: () => ({
      ...(systemInfo.serviceName === undefined ? {} : { service: systemInfo.serviceName }),
    }),
    apply: (answer) => {
      const levels = levelsOf(answer);
      if (levels === undefined || !isForMe(levels)) {
        return;
      }
      // The whole state: the hub owns the levels set over the air.
      applied = levels.version;
      logger.resetLevels('ota');
      logger.ota.setLevels(levels.levels, { actor: 'hub', reason: 'the state at start' });
    },
  },
});

// Back to the start in a test: testResets.$testRun().
testResets.register('leyyo.core.logger-hub', () => {
  applied = -1;
});
