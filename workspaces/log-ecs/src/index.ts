// @leyyo/node first: it loads @leyyo/core (and its Symbol.metadata polyfill) and the system values.
import '@leyyo/node';

export {
  ECS_FIELDS,
  EcsSchemaProvider,
  type EcsComponentTemplate,
  type EcsContextField,
  type EcsFieldType,
  type EcsMapping,
  type EcsSchemaProviderOptions,
  type EcsTarget,
} from './ecs.ts';
