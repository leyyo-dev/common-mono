// The polyfill must be the first import: decorators in the modules below need Symbol.metadata.
import './polyfill.ts';

export { createError, DeveloperError, InvalidValueError, BaseError } from './errors/base.error.ts';
export { MultipleError } from './errors/multiple.error.ts';
export {
  checkRevivable,
  ErrorDef,
  errorPool,
  reviveError,
  type ErrorDefOptions,
} from './errors/error-def.ts';
export {
  formatErrorText,
  localizeError,
  MapErrorTextSource,
  type ErrorTextSource,
} from './errors/i18n.ts';
export type { ErrorClass } from './errors/kind.ts';
export type {
  ErrorParams,
  PublicError,
  SerializedError,
  SerializedMultipleError,
} from './errors/types.ts';
export { ensureName, findByFqn, getFqn, isValidFqn, nameOf, setFqn } from './registry/fqn.ts';
export { linkReplacement, resolveForward, resolveOriginal } from './registry/forward.ts';
export { stableTopologicalSort, type OrderConstraint } from './registry/order.ts';
export {
  CORE_VERSION,
  DecoratorDef,
  Registry,
  registry,
  type AliasSpec,
  type AnyClass,
  type ApplyEvent,
  type DecoratorEntry,
  type DecoratorFilter,
  type DecoratorInherit,
  type DecoratorRef,
  type DecoratorRepeat,
  type DecoratorSpec,
  type DecoratorTarget,
} from './registry/registry.ts';
export { ClearProto, ClosedForAssign, Fqn, type ClearProtoOptions } from './registry/builtins.ts';

export { Component, getComponent } from './decorators/component.ts';
export { Trace, type TraceEntry } from './decorators/trace.ts';
export { Clamp } from './decorators/clamp.ts';
export { getComponentInfo, getTracedMembers, type ComponentInfo } from './metadata.ts';

export {
  arrayType,
  formatType,
  intersectionType,
  literalType,
  refType,
  tupleType,
  unionType,
  type ArrayNode,
  type IntersectionNode,
  type LiteralNode,
  type LiteralValue,
  type RefNode,
  type TupleNode,
  type TypeNode,
  type UnionNode,
} from './types/node.ts';
export { parseType, TypeSyntaxError } from './types/parser.ts';
export { List, type ListPredicate } from './types/list.ts';
export { asType, cloneTagged, getTypeTag, tagType, TYPE_TAG } from './types/tag.ts';
export { TypeCheckError, TypeMismatchError } from './types/errors.ts';
export {
  FAILED,
  formatPath,
  kindOf,
  WalkContext,
  type PathSegment,
  type TypeDef,
  type TypeVisitor,
  type Visited,
  type WalkMode,
  type WalkOptions,
} from './types/walk.ts';
export {
  defineEnum,
  defineLiteral,
  defineType,
  resolveType,
  type EnumOptions,
} from './types/type-registry.ts';
export {
  BUILTIN_TYPES,
  FALSE_WORDS,
  parseBoolean,
  parseNumber,
  TRUE_WORDS,
} from './types/builtins.ts';
export {
  assertType,
  cast,
  isType,
  tryCast,
  type CastOptions,
  type CastResult,
  type TypeInput,
} from './types/cast.ts';
