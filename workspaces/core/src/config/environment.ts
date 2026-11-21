// leyyo-define:literal
const ITEMS = ['production', 'development', 'staging', 'test'] as const;
/** A deployment environment; the values of `NODE_ENV` and `DEPLOY_ENV`. */
export type Environment = (typeof ITEMS)[number];
/** Every deployment environment. */
export const EnvironmentItems: readonly [Environment, ...Environment[]] = ITEMS;
