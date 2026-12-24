import { builtin } from '../registry/builtins.ts';
import { registry } from '../registry/registry.ts';
import type { ConfigClass } from './decorators.ts';
import { config } from './engine.ts';

const injectConfigDef = builtin('leyyo.core.InjectConfig', () =>
  registry.define<ConfigClass, 'accessor'>({
    fqn: 'leyyo.core.InjectConfig',
    targets: ['accessor'],
    category: 'di',
    tags: ['config'],
    replace: (cls) => ({
      get: (): unknown => config.get(cls),
    }),
  }),
);

/**
 * Injects a config section: every read gives its current values (also after a change while running), so
 * the accessor never keeps an old copy: `@InjectConfig(DbConfig) accessor db!: DbConfig`.
 */
export const InjectConfig = injectConfigDef.factory(
  <T>(cls: ConfigClass<T>) =>
    injectConfigDef.decorate(cls as ConfigClass) as unknown as <This>(
      target: ClassAccessorDecoratorTarget<This, T>,
      context: ClassAccessorDecoratorContext<This, T>,
    ) => ClassAccessorDecoratorResult<This, T>,
);
