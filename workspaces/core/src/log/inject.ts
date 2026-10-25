import { builtin } from '../registry/builtins.ts';
import { registry } from '../registry/registry.ts';
import { logger, type Logger } from './logger.ts';

const injectLoggerDef = builtin('leyyo.core.InjectLogger', () =>
  registry.define({
    fqn: 'leyyo.core.InjectLogger',
    targets: ['accessor'],
    category: 'di',
    tags: ['log'],
    replace: () => ({
      get(this: object): Logger {
        // Named after the instance's class (or the class itself for a static accessor).
        return logger.named(this);
      },
    }),
  }),
);

/** Gives a class its own logger, named after it: `@InjectLogger() accessor log!: Logger`. */
export const InjectLogger = injectLoggerDef.factory(
  () =>
    injectLoggerDef.decorate() as unknown as <This>(
      target: ClassAccessorDecoratorTarget<This, Logger>,
      context: ClassAccessorDecoratorContext<This, Logger>,
    ) => ClassAccessorDecoratorResult<This, Logger>,
);
