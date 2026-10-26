// @leyyo/node first: it loads @leyyo/core (and its Symbol.metadata polyfill) and the Node writer.
import '@leyyo/node';

export {
  PinoWriterProvider,
  PinoWriterSetup,
  type PinoTransportOptions,
  type PinoWriterOptions,
  type PinoWriterSetupOptions,
} from './pino.ts';
// pino is installed by this package only; applications import it from here (one copy).
export {
  pino,
  type DestinationStream,
  type Logger as PinoLogger,
  type LoggerOptions as PinoLoggerOptions,
} from 'pino';
