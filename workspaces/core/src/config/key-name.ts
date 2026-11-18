import type { ConfigKeyCase } from './config-key-case.ts';

// No other imports: the editor entry of @leyyo/core (src/editor) uses it without loading the core.
/**
 * The key of a field name in a key case.
 * `upper-snake` gives the environment key of a field (`poolSize` → `POOL_SIZE`).
 * @internal
 */
export function keyOfName(name: string, keyCase: ConfigKeyCase): string {
  if (keyCase === 'as-is') {
    return name;
  }
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .split(/[\s_-]+/)
    .filter((w) => w !== '')
    .map((w) => w.toLowerCase());
  switch (keyCase) {
    case 'kebab':
      return words.join('-');
    case 'snake':
      return words.join('_');
    case 'upper-snake':
      return words.join('_').toUpperCase();
  }
}
