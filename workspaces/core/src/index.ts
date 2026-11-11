// The polyfill must be the first import: decorators in the modules below need Symbol.metadata.
import './polyfill.ts';
// Next: a second copy of leyyo/core fails before any of its definitions reach the shared registries.
import './guard.ts';

export {
  createError,
  DeveloperError,
  InvalidValueError,
  BaseError,
  LateSetupError,
} from './errors/base.error.ts';
export { BUILTIN_ERROR_GROUPS, defineErrorGroup, isErrorGroup } from './errors/group.ts';
export { MultipleError } from './errors/multiple.error.ts';
export {
  HTTP_ERROR_CLASSES,
  HttpError,
  HttpErrorRegistry,
  httpErrorRegistry,
  BadGatewayError,
  BadRequestError,
  ConflictError,
  ContentTooLargeError,
  ExpectationFailedError,
  FailedDependencyError,
  ForbiddenError,
  GatewayTimeoutError,
  GoneError,
  HttpVersionNotSupportedError,
  InsufficientStorageError,
  InternalServerError,
  LengthRequiredError,
  LockedError,
  LoopDetectedError,
  MethodNotAllowedError,
  MisdirectedRequestError,
  NetworkAuthenticationRequiredError,
  NotAcceptableError,
  NotExtendedError,
  NotFoundError,
  NotImplementedError,
  PaymentRequiredError,
  PreconditionFailedError,
  PreconditionRequiredError,
  ProxyAuthenticationRequiredError,
  RangeNotSatisfiableError,
  RequestHeaderFieldsTooLargeError,
  RequestTimeoutError,
  ServiceUnavailableError,
  TooEarlyError,
  TooManyRequestsError,
  UnauthorizedError,
  UnavailableForLegalReasonsError,
  UnprocessableContentError,
  UnsupportedMediaTypeError,
  UpgradeRequiredError,
  UriTooLongError,
  VariantAlsoNegotiatesError,
} from './errors/http.errors.ts';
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
export { errorServices, type ErrorServices } from './errors/error-services.ts';
export { ErrorsConfig } from './errors/errors.config.ts';
export type {
  ErrorItem,
  ErrorParams,
  ErrorResponse,
  PublicError,
  SerializedError,
  SerializedMultipleError,
} from './errors/types.ts';
export {
  defineFqnScope,
  ensureName,
  findByFqn,
  FqnScope,
  getFqn,
  isValidFqn,
  nameOf,
  setFqn,
} from './registry/fqn.ts';
export { linkReplacement, resolveForward, resolveOriginal } from './registry/forward.ts';
export { stableTopologicalSort, type OrderConstraint } from './registry/order.ts';
export {
  PackageAssets,
  packageAssets,
  type AssetFile,
  type AssetFolder,
} from './registry/package-assets.ts';
export { PackageGuard, packageGuard } from './registry/package-guard.ts';
export {
  Stereotypes,
  stereotypes,
  type StereotypeEntry,
  type StereotypeInfo,
  type StereotypeKind,
  type StereotypeMap,
  type StereotypeMarkOptions,
  type StereotypeTarget,
  type StereotypesLeyyo,
} from './registry/stereotype.ts';
export { createTestStage, type TestStage } from './registry/test-stage.ts';
export { testResets, type TestReset, type TestResets } from './registry/test-resets.ts';
export {
  BUILTIN_CATEGORIES,
  BUILTIN_CONTEXTS,
  CORE_VERSION,
  DecoratorDef,
  Registry,
  registry,
  type AliasSpec,
  type AnyClass,
  type ApplyEvent,
  type DecoratorEntry,
  type DecoratorFactory,
  type DecoratorFilter,
  type DefinitionFilter,
  type DecoratorInherit,
  type DecoratorRef,
  type DecoratorRepeat,
  type DecoratorSpec,
  type DecoratorTarget,
  type UniversalDecorator,
} from './registry/registry.ts';
export {
  builtin,
  ClearProto,
  ClosedForAssign,
  Fqn,
  type ClearProtoOptions,
} from './registry/builtins.ts';
export {
  defineRule,
  IgnoreRules,
  preset,
  rules,
  rulesOf,
  type ClassRule,
  type RuleBase,
  type RuleClass,
  type RuleUseOf,
} from './registry/rule.ts';

export {
  isLazyRef,
  lazyRef,
  token,
  Token,
  type AbstractType,
  type ConcreteType,
  type InjectionKey,
  type LazyRef,
} from './di/token.ts';
export {
  Container,
  container,
  inject,
  Injectable,
  ProviderError,
  type ClassProvider,
  type ContainerOptions,
  type FactoryProvider,
  type InitScope,
  type InjectableFactory,
  type InjectableOptions,
  type KeyRef,
  type ProviderSpec,
  type Scope,
  type ValueProvider,
} from './di/container.ts';
export { fork, Inject } from './di/decorators.ts';
export type { CallScoped } from './di/call-instances.ts';
export { callRunner, type CallRunner, type CallRunOptions } from './di/call-runner.ts';
export { Overridable, Overrider, overridesOf, type OverrideInfo } from './di/override.ts';
export { cycleIn, stronglyConnected } from './di/graph.ts';
export {
  OnBootstrap,
  OnDrain,
  OnReady,
  OnShutdown,
  type HookEntry,
  type HookOptions,
  type HookStage,
} from './lifecycle/hooks.ts';
export {
  Lifecycle,
  lifecycle,
  LifecycleHookError,
  LifecycleTimeoutError,
  type HookReport,
  type LifecycleOptions,
  type LifecycleState,
} from './lifecycle/lifecycle.ts';
export { $testResetSetup, isSetupDone, setupError } from './lifecycle/setup.ts';

export {
  arrayType,
  formatType,
  intersectionType,
  literalType,
  refType,
  substituteType,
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
  type PropertyDirection,
  type TypeDef,
  type TypeProperty,
  type TypePropertyContext,
  type FieldInfo,
  type FieldRunner,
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
  generic,
  isType,
  toNode,
  tryCast,
  type CastOptions,
  type CastResult,
  type TypeInput,
} from './types/cast.ts';
export { classNode, classOfNode } from './types/type-registry.ts';
export {
  Catalog,
  catalog,
  defineUnit,
  Unit,
  UnitLoadError,
  type UnitLoadOptions,
  type UnitScope,
  type UnitSpec,
  type UnitState,
} from './catalog/unit.ts';
export { dynamic } from './pipeline/dynamic.ts';
export {
  defineValidator,
  definePipe,
  Dto,
  Exclude,
  Expose,
  Field,
  Groups,
  ValidateIf,
  fieldsOf,
  genericsOf,
  isDto,
  REMOVE,
  ruleOf,
  type DtoGenerics,
  type DtoOptions,
  type FieldKeys,
  type FieldOptions,
  type FieldPipe,
  type FieldSpec,
  type FieldType,
  type FieldValidator,
  type PipeMode,
  type PipeSpec,
  type RuleContext,
  type RuleDecorator,
  type RuleFactory,
  type RuleProperty,
  type RulePropertyContext,
  type RuleUse,
  type ValidateIfFn,
  type ValidatorSpec,
} from './pipeline/rules.ts';
export { scopeNodeOf, type RuleScope } from './pipeline/scope.ts';
export {
  defineGroup,
  defineView,
  RuleSet,
  ruleSets,
  type RuleSetKind,
  type RuleSetRef,
} from './pipeline/rule-set.ts';
export {
  IntersectionType,
  OmitType,
  PartialType,
  PickType,
  type DtoClass,
} from './pipeline/mapped.ts';
export {
  checkRule,
  parseInput,
  RuleViolationError,
  ValidationError,
  type CheckRuleOptions,
  type ParseOptions,
} from './pipeline/input.ts';
export {
  Pii,
  redact,
  transform,
  type PiiMask,
  type PiiOptions,
  type ViewOptions,
} from './pipeline/output.ts';
export { HandlerContext, type HandlerCall } from './handler/context.ts';
export {
  defineEndpoint,
  defineHost,
  hostOf,
  Input,
  Output,
  VIEW,
  type EndpointSpec,
  type HostSpec,
  type InputOptions,
  type IoOptions,
  type OutputOptions,
} from './handler/endpoint.ts';
export { serialize, toErrorResult, type HandlerResult } from './handler/result.ts';
export {
  compileHandler,
  type CompileOptions,
  type HandlerPlan,
  type InvokeResult,
  type PlannedMiddleware,
} from './handler/compile.ts';
export {
  defineCheck,
  defineEnricher,
  defineInterceptor,
  MiddlewareDef,
  type CheckCallback,
  type CheckFailure,
  type CheckStage,
  type EnrichCallback,
  type InterceptCallback,
  type MiddlewareCallback,
  type MiddlewareKind,
  type MiddlewareSpec,
} from './handler/middleware.ts';
export {
  Duration,
  durationLimits,
  HandlerTimeoutError,
  Timeout,
  type DurationKind,
  type DurationLimits,
  type DurationReport,
} from './handler/duration.ts';
export {
  pipeline,
  PipelineSettings,
  type AppMiddleware,
  type PipelineConfig,
} from './handler/pipeline.ts';
export {
  AUTH_CLAIMS,
  AUTH_SCHEME,
  AUTH_TOKEN,
  fieldGuard,
  GROUPS,
  PERMISSIONS,
  permissionCheck,
  ROLES,
  type AccessCaller,
  type FieldGuard,
  type FieldGuardHook,
  type PermissionCheck,
  type PermissionHook,
  type PermissionQuery,
} from './auth/auth.ts';
export {
  ApiKey,
  Authenticate,
  CheckAudience,
  CheckIssuer,
  DenyGroup,
  DenyPermission,
  DenyRole,
  HasGroup,
  HasPermission,
  HasRole,
  LoadPermissions,
  Public,
  RequireScope,
} from './security/security.ts';
export {
  Allow,
  Authorize,
  Deny,
  LoadSubject,
  Policy,
  policy,
  PolicyDeniedError,
  PolicyEngine,
  SUBJECT,
  type AuthorizeOptions,
  type PolicySubject,
  type PolicyView,
} from './policy/policy.ts';
export {
  CanClear,
  CanSet,
  CanUpdate,
  CanView,
  DenyClear,
  DenySet,
  DenyUpdate,
  DenyView,
  fieldAccess,
  FieldAccessDeniedError,
  FieldAccessEngine,
  Key,
  type FieldAccessRule,
  type FieldOperation,
} from './pipeline/access.ts';
export { callScope, runInScope, setCallScope, type CallScope } from './handler/scope.ts';
export { Email, Host, Port, Url, type UrlOptions } from './pipeline/validators.ts';
export {
  Alias,
  ClearEnv,
  Config,
  configOptionsOf,
  forkConfig,
  ConfigKey,
  ConfigKeyCaseItems,
  OnConfigChange,
  Secret,
  type ClearEnvCheck,
  type ConfigClass,
  type ConfigRef,
  type ConfigKeyCase,
  type ConfigKeyOptions,
  type ConfigOptions,
  type OtaTransform,
  type SecretOptions,
} from './config/decorators.ts';
export { HookSet, type HookEmitScope, type HookSetLeyyo } from './hook/hook-set.ts';
export {
  messagingHookTool,
  type MessagingEndpoint,
  type MessagingEndpointInput,
  type MessagingHook,
  type MessagingHookTool,
} from './hook/messaging-hook.ts';
export { MessagingKindItems, type MessagingKind } from './hook/messaging-kind.ts';
export {
  messagingPolicyTool,
  type MessagingPolicy,
  type MessagingPolicyTool,
  type MessagingTarget,
} from './hook/messaging-policy.ts';
export {
  messagingCommandTool,
  MessagingConfig,
  type MessagingCommandTool,
  type MessagingReaderCommand,
  type MessagingReaderControl,
  type MessagingReaderKey,
} from './hook/messaging-commands.ts';
export { errorHub, type ErrorHub, type ErrorRaised, type ErrorWatch } from './hook/error-hub.ts';
export {
  callEndpointTool,
  type CallEndpoint,
  type CallEndpointInput,
  type CallEndpointTool,
} from './hook/call-endpoint.ts';
export { CallKindItems, type CallKind } from './hook/call-kind.ts';
export { CallRoleItems, type CallRole } from './hook/call-role.ts';
export { MessagingRoleItems, type MessagingRole } from './hook/messaging-role.ts';
export {
  hub,
  type Hub,
  type HubArea,
  type HubChannel,
  type HubResync,
  type HubNeedOptions,
  type HubTopicListener,
  type HubTopicMode,
  type HubTopics,
  type HubUseOptions,
} from './hook/hub.ts';
export {
  defineLocalEvent,
  localEvents,
  OnLocalEvent,
  type LocalEvent,
  type LocalEvents,
  type LocalListener,
} from './hook/local-events.ts';
export {
  isHookTransport,
  type DigestKey,
  type HookAddOptions,
  type HookConsumeOptions,
  type HookTransport,
  type TransportHookOptions,
} from './hook/hook-transport.ts';
export { hookReplyTool, type HookReply, type HookReplyTool } from './hook/hook-reply.ts';
export {
  sourceHooks,
  sourceHookTool,
  type SecretDigest,
  type SourceClosed,
  type SourceCloseInput,
  type SourceConfigInfo,
  type SourceHook,
  type SourceHooks,
  type SourceHookTool,
  type SourceOpened,
  type SourceOpenInput,
} from './hook/source-hook.ts';
export {
  sourceSettings,
  type SourceOwner,
  type SourceSettings,
  type SourceSettingsTool,
} from './config/source-settings.ts';
export {
  config,
  ConfigEngine,
  ConfigLoadError,
  ConfigValueError,
  flattenConfig,
  OtaRejectedError,
  OtaRolledBackError,
  type ConfigAuditEntry,
  type ConfigKeyReport,
  type ConfigKeyStatus,
  type ConfigListener,
  type ConfigSource,
  type OtaOptions,
  type RemoteConfigSource,
} from './config/engine.ts';
export { InjectConfig } from './config/inject.ts';
export {
  Settings,
  SettingsEngine,
  settings,
  type RemoteSettingsSource,
  type SettingsChangeOptions,
  type SettingsValues,
} from './config/settings.ts';
export { CommonConfig, EnvironmentItems, type Environment } from './config/common.ts';
export { LogConfig } from './config/log.config.ts';
export { callLanguage, errorTexts, type CallLanguage, type ErrorTexts } from './asl/language.ts';
export { LanguageCodeItems, type LanguageCode } from './asl/language-code.ts';
export {
  appCall,
  callHandler,
  cliCall,
  messaging,
  type AppCallFields,
  type CallHandlerFields,
  type CliCallFields,
  type MessagingFields,
} from './asl/call.ctx.ts';
export {
  correlation,
  CorrelationConfig,
  type Correlation,
  type CorrelationOptions,
  type HeaderBag,
} from './asl/correlation.ts';
export { propagation, type Propagation } from './asl/propagation.ts';
export {
  callAttributes,
  type CallAttributeField,
  type CallAttributes,
  type CallAttributeValue,
} from './asl/call-attributes.ts';
export {
  tracing,
  type CallTracer,
  type TraceAttribute,
  type TraceIds,
  type Tracing,
  type TraceSpan,
} from './asl/tracing.ts';
export { LogLevelItems, type LineLevel, type LogLevel } from './log/level.ts';
export { LogFormatItems, type LogContext, type LogFormat, type LogRecord } from './log/record.ts';
export {
  LogWriterProvider,
  LogWriterSetup,
  type LogLine,
  type LogWriterOptions,
  type LogWriterSetupOptions,
} from './log/provider.ts';
export {
  LogSchemaProvider,
  LogSchemaSetup,
  type ContextReader,
  type LogSchemaOptions,
  type LogSchemaSetupOptions,
} from './log/schema.ts';
export { renderText } from './log/text.ts';
export {
  logger,
  Logger,
  RootLogger,
  type LazyFields,
  type LevelMatch,
  type LevelPatch,
  type LevelRule,
  type LevelSource,
  type LogFields,
  type LoggerTarget,
  type LogStatus,
  type OtaChange,
  type PiiKey,
  type PiiKeyPatch,
  type PiiKeySource,
} from './log/logger.ts';
export { InjectLogger } from './log/inject.ts';
export {
  BUILTIN_PROVIDER_AREAS,
  Provider,
  provider,
  ProviderPool,
  ProviderSetup,
  type ProviderAreaSpec,
  type ProviderClass,
  type ProviderFactory,
} from './provider/pool.ts';
export { AttachGuard, attachGuard, type AttachCheck } from './provider/attach-guard.ts';
export {
  BUILTIN_PII_KEYS,
  DEFAULT_LOG_LIMITS,
  ERROR_LOGGED,
  REDACTED,
  type ErrorLoggedMark,
  type LogLimits,
  type LoggedCause,
  type LoggedError,
} from './log/value.ts';
export { KnownPii, knownPii } from './pipeline/known-pii.ts';

// Node.js: async local storage, config sources and system values, uncaught errors.
export {
  Asl,
  asl,
  type AslKind,
  type ContextId,
  type RunOptions,
  type TestContextOptions,
} from './asl/asl.ts';
export {
  $leyyoAslFieldsWhere,
  defineAslRules,
  type AslField,
  type AslFieldRule,
  type AslRuleSet,
  type AslRuleSetBase,
  type AslSchema,
} from './asl/rules.ts';
import './config/install.ts';
export {
  envSource,
  fileSource,
  type EnvSourceOptions,
  type FileSourceOptions,
} from './config/sources.ts';
export { readSystemInfo, systemInfo, type SystemInfo } from './config/system.ts';
import './log/install.ts';
export { handleUncaught, $leyyoUncaughtHandler, type UncaughtOptions } from './log/uncaught.ts';

// The resets of the singletons above, for testResets.$testRun() of a test kit.
import './registry/core-resets.ts';

// The area of the logger on the hub.
import './log/logger-hub.ts';
import './hook/error-hub.ts';
import './hook/call-endpoint.ts';
