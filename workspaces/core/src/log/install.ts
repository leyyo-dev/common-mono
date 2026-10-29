import { logger } from './logger.ts';
import { provider } from '../provider/pool.ts';
import { StdoutWriterProvider } from './stdout.ts';

// On Node, lines go to stdout (what a container platform collects) unless the application
// defines its own writer, and stack paths of the project are written as `~/`.
provider.setDefault(StdoutWriterProvider.create().instance());
logger.addStackPrefix(process.cwd());
