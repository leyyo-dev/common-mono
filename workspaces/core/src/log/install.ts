import { logger } from './logger.ts';

// Stack paths of the project are written as `~/`.
logger.addStackPrefix(process.cwd());
