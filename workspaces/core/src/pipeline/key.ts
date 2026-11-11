import { builtin } from '../registry/builtins.ts';
import { registry } from '../registry/registry.ts';

const keyDef = builtin('leyyo.core.Key', () =>
  registry.define({
    fqn: 'leyyo.core.Key',
    targets: ['field', 'accessor'],
    category: 'field',
    tags: ['key'],
  }),
);

/**
 * Marks a field as (part of) the key of its record; a composite key marks each of its fields.
 * Field rules cannot be put on a key. Entity packages alias it (`@Id`) or tag theirs `key`.
 */
export const Key = keyDef.factory(() => keyDef.decorate());
