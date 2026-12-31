// The polyfill must be the first import: decorators in the modules below need Symbol.metadata.
import './polyfill.ts';
// Next: a second copy of leyyo/core fails before any of its definitions reach the shared registries.
import './leyyo/guard.ts';

export {
  createError,
  DeveloperError,
  InvalidValueError,
  BaseError,
  LateSetupError,
  setErrorWatcher,
} from './errors/base.error.ts';
export { DeveloperWarning } from './errors/developer-warning.ts';
export { tasks, type TaskRequest, type Tasks, type TaskSpec } from './lifecycle/tasks.ts';
export {
  Command,
  commands,
  type CommandHandler,
  type CommandInfo,
  type CommandInput,
  type CommandOptionInfo,
  type CommandOptions,
  type Commands,
} from './lifecycle/commands.ts';
export { CommandUsageError } from './lifecycle/command-usage.error.ts';
export { shutdownSignals, type ShutdownSignals } from './lifecycle/shutdown-signals.ts';
export {
  isolateProcessHost,
  nodeProcessHost,
  processHost,
  type CurrentProcessHost,
  type ProcessFatalKind,
  type ProcessHost,
  type ProcessSignal,
} from './lifecycle/process-host.ts';
export { SchemaConfig } from './config/schema.config.ts';
export { schemaSteps, type SchemaStep, type SchemaSteps } from './lifecycle/schema-steps.ts';
export {
  connections,
  type Connection,
  type Connections,
  type ConnectionSpec,
  type ConnectionUse,
  type ProbeSource,
} from './provider/connections.ts';
export {
  healthChecks,
  type HealthBackend,
  type HealthChecks,
  type HealthCheckSpec,
} from './infra/health-checks.ts';
export {
  metricFactory,
  type MetricBackend,
  type MetricCounter,
  type MetricFactory,
  type MetricFactoryLeyyo,
  type MetricGauge,
  type MetricHistogram,
  type MetricHistogramSample,
  type MetricLabels,
  type MetricSample,
  type MetricSnapshot,
  type MetricSpec,
} from './infra/metric-factory.ts';
export { drainNeeds, type DrainBackend, type DrainNeeds } from './infra/drain-needs.ts';
export { patternSafety, type PatternSafety } from './infra/pattern-safety.ts';
export {
  transportPolicy,
  type TransportConnection,
  type TransportException,
  type TransportInsecure,
  type TransportPolicy,
  type TransportVerdict,
} from './infra/transport-policy.ts';
export { TransportInsecureConfig } from './infra/transport-insecure.config.ts';
export { TransportConfig } from './config/transport.config.ts';
export { TransportTlsItems, type TransportTls } from './infra/transport-tls.ts';
export { developerWarnings, type DeveloperWarnings } from './log/developer-warnings.ts';
export { WarningSettings } from './log/warning.settings.ts';
export {
  Suppress,
  suppressions,
  type SuppressOptions,
  type Suppressions,
  type WarningTarget,
} from './log/suppress.ts';
export { developerTodos, type DeveloperTodos } from './log/developer-todos.ts';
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
export { checkRevivable, ErrorDef, reviveError, type ErrorDefOptions } from './errors/error-def.ts';
export { errorPool, type ErrorPool } from './errors/error-pool.ts';
export {
  formatErrorText,
  localizeError,
  type ErrorI18nSource,
} from './errors/error-i18n-source.ts';
export type { ErrorClass } from './errors/kind.ts';
export { errorOrigin, type ErrorOrigin } from './errors/error-origin.ts';
export { errorServices, type ErrorServices } from './errors/error-services.ts';
export { errorHeaders, type ErrorHeaders } from './errors/error-headers.ts';
export { ErrorsConfig } from './config/errors.config.ts';
export { ConnectionsConfig } from './config/connections.config.ts';
export { HubConfig } from './config/hub.config.ts';
export { DEFAULT_STOP_TIMEOUT_MS, LifecycleConfig } from './config/lifecycle.config.ts';
export type {
  ErrorItem,
  ErrorParams,
  ErrorChainLink,
  ErrorResponse,
  PublicError,
  SerializedError,
  SerializedMultipleError,
} from './errors/types.ts';
export {
  classFqnOf,
  type FqnName,
  defineNamespace,
  ensureName,
  findByFqn,
  getFqn,
  isValidFqn,
  knownFqns,
  nameOf,
  Namespace,
  setFqn,
} from './registry/fqn.ts';
export { urnTool, type ParsedUrn, type UrnPart, type UrnTool } from './registry/urn-tool.ts';
export { nameMatcher, type NameMatcher } from './registry/name-matcher.ts';
export {
  namespaceTool,
  type NamespaceLock,
  type NamespaceTool,
  type PackageOfFile,
} from './registry/namespace-tool.ts';
export { linkReplacement, resolveForward, resolveOriginal } from './registry/forward.ts';
export { stableTopologicalSort, type OrderConstraint } from './registry/order.ts';
export {
  PackageAssets,
  packageAssets,
  type AssetFile,
  type AssetFolder,
} from './registry/package-assets.ts';
export {
  BundledAssetSource,
  nodeAssetSource,
  type AssetSource,
  type InstalledPackage,
} from './registry/asset-source.ts';
export {
  PackageGuard,
  packageGuard,
  type PackageRegisterOptions,
} from './registry/package-guard.ts';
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
  type DecoratorLike,
  type DefinitionFilter,
  type DecoratorInherit,
  type DecoratorRef,
  type DecoratorRepeat,
  type DecoratorSpec,
  type DecoratorTarget,
  type RestrictedClassContext,
  type DecoratorContextMap,
  type UniversalDecorator,
} from './registry/registry.ts';
export {
  builtin,
  ClearProto,
  ClosedForAssign,
  FinalClass,
  Fqn,
  Singleton,
  StaticClass,
  type ClearProtoOptions,
} from './registry/builtins.ts';
export {
  defineRule,
  IgnoreRules,
  Preset,
  rules,
  rulesOf,
  type ClassRule,
  type RuleBase,
  type RuleClass,
  type RuleUseOf,
} from './registry/rule.ts';

export { isPlainObject } from './constants.ts';
export { languageTags, type LanguageRange, type LanguageTags } from './asl/language-tags.ts';
export { timeLimits, type TimeLimits } from './handler/time-limits.ts';
export { closing, type Closing } from './provider/closing.ts';
export { setupChecks, type SetupCheckSubject, type SetupChecks } from './provider/setup-checks.ts';
export {
  isLazyRef,
  lazyRef,
  token,
  Token,
  type AbstractType,
  type ConcreteType,
  type InjectionKey,
  type LazyRef,
  type TokenOptions,
} from './di/token.ts';
export {
  Container,
  container,
  containerOf,
  inject,
  Injectable,
  type ClassProvider,
  type ContainerOptions,
  type FactoryProvider,
  type InitOptions,
  type InitScope,
  type InjectableFactory,
  type InjectableOptions,
  type KeyRef,
  type ProviderSpec,
  type Scope,
  type ValueProvider,
} from './di/container.ts';
export { ProviderError } from './di/provider.error.ts';
export { ProviderTimeoutError } from './di/provider-timeout.error.ts';
export { fork, Inject } from './di/decorators.ts';
export type { CallScoped } from './di/call-instances.ts';
export { callRunner, type CallRunner, type CallRunOptions } from './di/call-runner.ts';
export { Overridable, Overrider, overridesOf, type OverrideInfo } from './di/override.ts';
export { cycleIn, stronglyConnected } from './di/graph.ts';
export {
  OnBootstrap,
  OnDrain,
  OnReady,
  OnServe,
  OnVerify,
  OnShutdown,
  type HookEntry,
  type HookCall,
  type HookOptions,
  type HookStage,
} from './lifecycle/hooks.ts';
export {
  Lifecycle,
  lifecycle,
  type HookReport,
  type LifecycleOptions,
  type LifecycleState,
  type StopOptions,
} from './lifecycle/lifecycle.ts';
export { LifecycleHookError } from './lifecycle/lifecycle-hook.error.ts';
export { LifecycleTimeoutError } from './lifecycle/lifecycle-timeout.error.ts';
export { HubTimeoutError } from './hook/hub-timeout.error.ts';
export { $testResetSetup, isSetupDone, setupError } from './lifecycle/setup.ts';
export {
  lifecycleExtensions,
  type LifecycleExtension,
  type LifecycleExtensions,
} from './lifecycle/extensions.ts';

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
export { parseType } from './types/parser.ts';
export { TypeSyntaxError } from './types/type-syntax.error.ts';
export { List, type ListPredicate } from './types/list.ts';
export { asType, cloneTagged, getTypeTag, tagType, TYPE_TAG } from './types/tag.ts';
export { TypeCheckError } from './types/type-check.error.ts';
export { ChoiceMismatchError, TypeMismatchError } from './types/type-mismatch.error.ts';
export { TooManyIssuesError } from './types/too-many-issues.error.ts';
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
  type DefineEnumOptions,
} from './types/type-registry.ts';
export { valueDisplays, type ValueDisplay, type ValueDisplays } from './types/value-displays.ts';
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
  contractNames,
  type ContractNames,
  type ContractNameScope,
  type ContractOwner,
} from './types/contract-names.ts';
export type { DerivationContext, DerivedName } from './types/derived-name.ts';
export {
  Catalog,
  catalog,
  type UnitLoadedEvent,
  type UnitLoadedListener,
} from './catalog/catalog.ts';
export {
  appGraph,
  type AppGraph,
  type AppGraphBuilder,
  type AppGraphContributor,
  type AppGraphData,
  type AppGraphEdge,
  type AppGraphNode,
} from './di/app-graph.ts';
export { lazyEntry, type LazyEntry } from './catalog/lazy-entry.ts';
export {
  Lazy,
  lazyMode,
  type LazyMode,
  type LazyOptions,
  type LazyRecord,
} from './catalog/lazy.ts';
export {
  lazyRecords,
  type LazyHostData,
  type LazyLoadResult,
  type LazyHostDecorators,
  type LazyRecordMethod,
  type LazyRecords,
} from './catalog/lazy-records.ts';
export {
  lazyFqnOf,
  lazyHost,
  type LazyEntryLike,
  type LazyHost,
  type LazyHostErrors,
  type LazyHostSpec,
} from './handler/lazy-host.ts';
export {
  defineUnit,
  Unit,
  type UnitLoadOptions,
  type UnitScope,
  type UnitSpec,
  type UnitState,
} from './catalog/unit.ts';
export { UnitLoadError } from './catalog/unit-load.error.ts';
export {
  Isolated,
  isolated,
  type IsolatedArgs,
  type IsolatedEntry,
  type IsolatedInvoker,
  type IsolatedMethod,
  type IsolatedRelay,
  type IsolatedRelayCallOptions,
  type IsolatedRelayHandler,
  type IsolatedRelayLeyyo,
  type IsolatedResult,
  type IsolatedRunner,
  type IsolatedRunnerLeyyo,
  type IsolatedRunOptions,
  type IsolatedTarget,
} from './isolated/isolated.ts';
export { IsolatedAbortedError } from './isolated/isolated-aborted.error.ts';
export { IsolatedTimeoutError } from './isolated/isolated-timeout.error.ts';
export { IsolatedWorkerError } from './isolated/isolated-worker.error.ts';
export { dynamic } from './pipeline/dynamic.ts';
export {
  defineValidator,
  definePipe,
  Dto,
  Exclude,
  Expose,
  Field,
  Groups,
  AllowExtraProperties,
  Infer,
  ServerSet,
  Strict,
  ValidateIf,
  extraModeOf,
  classRulesOf,
  defineShape,
  fieldsOf,
  fieldsOfNode,
  isShape,
  shapeClassOf,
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
  type ShapeRules,
  type PipeDecorator,
  type PipeFactory,
  type PipeInit,
  type PipeMode,
  type PipeSpec,
  type PipeUse,
  type RuleContext,
  type RuleDecorator,
  type RuleFactory,
  type RuleTarget,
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
  MergePatchType,
  PartialType,
  PickType,
  RequiredType,
  type DtoClass,
} from './pipeline/mapped.ts';
export {
  checkRule,
  inputWriteMarks,
  jsonInput,
  parseInput,
  type CheckRuleOptions,
  type InputWriteMarks,
  type JsonInput,
  type ParseOptions,
} from './pipeline/input.ts';
export { RuleViolationError } from './pipeline/rule-violation.error.ts';
export { ValidationError } from './pipeline/validation.error.ts';
export { FIELD_ISSUES, FieldIssueList, type FieldIssues } from './pipeline/field-issues.ts';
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
  middlewareChains,
  type MiddlewareChain,
  type MiddlewareChains,
} from './handler/middleware-chain.ts';
export {
  defineEndpoint,
  defineHost,
  hostOf,
  Input,
  InputFor,
  NoInput,
  Output,
  RawInput,
  RawOutput,
  TYPED_BY_SCHEMA_TAG,
  ANSWERS_RESULT_TAG,
  ANSWERS_STEPS_TAG,
  ENTITY_TAG,
  VIEW,
  type EndpointSpec,
  type HostSpec,
  type InputForOptions,
  type InputOptions,
  type IoOptions,
  type OutputOptions,
} from './handler/endpoint.ts';
export {
  HIDDEN_ERROR_NAME,
  HIDDEN_ERROR_NAMES,
  serialize,
  toErrorResult,
  type HandlerResult,
} from './handler/result.ts';
export {
  compileHandler,
  type CompileOptions,
  type HandlerPlan,
  type InvokeResult,
  type PlannedMiddleware,
} from './handler/compile.ts';
export { StreamStoppedError } from './handler/stream-stopped.error.ts';
export {
  defineCheck,
  defineEnricher,
  defineInterceptor,
  MiddlewareDef,
  ROUTE_ONLY_TAG,
  Skip,
  type CheckCallback,
  type CheckFailure,
  type CheckStage,
  type EnrichCallback,
  type InterceptCallback,
  type InterceptorScope,
  type MiddlewareCallback,
  type MiddlewareKind,
  type MiddlewareLevel,
  type MiddlewareScope,
  type MiddlewareSpec,
  type MiddlewareUse,
  type SkipOptions,
} from './handler/middleware.ts';
export {
  Duration,
  durationLimits,
  Timeout,
  type DurationKind,
  type DurationLimits,
  type DurationReport,
} from './handler/duration.ts';
export { HandlerTimeoutError } from './handler/handler-timeout.error.ts';
export {
  pipeline,
  PipelineSettings,
  type AppMiddleware,
  type ErrorMapper,
  type PipelineConfig,
  type ThrownClass,
} from './handler/pipeline.ts';
export {
  AUTH_CLAIMS,
  AUTH_SCHEME,
  AUTH_TOKEN,
  everyFieldVisible,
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
export { securityDocs, type SecurityDocSource, type SecurityDocs } from './auth/security-docs.ts';
export { InputWriteItems, type InputWrite } from './auth/input-write.ts';
export {
  CALL_REQUEST,
  requestTls,
  type CallRequest,
  type ProxyTlsResolver,
  type RequestTls,
} from './handler/call-request.ts';
export { Key } from './pipeline/key.ts';
export {
  callScope,
  runInScope,
  setCallScope,
  type CallOrigin,
  type CallScope,
} from './handler/scope.ts';
export {
  Email,
  Host,
  Integer,
  PlainText,
  Port,
  ToEmail,
  Transitions,
  Url,
  type IntegerOptions,
  type PlainTextOptions,
  type TransitionMap,
  type UrlOptions,
} from './pipeline/validators.ts';
export { defineFormat, type FormatSpec, type FormatTool } from './pipeline/format.ts';
export {
  typeRecords,
  TYPE_RECORDS_VERSION,
  type HandlerSignature,
  type TypeRecord,
  type TypeRecordField,
  type TypeRecords,
} from './pipeline/type-records.ts';
export {
  recordFields,
  type RecordFieldMap,
  type RecordFields,
  type RecordRuleKinds,
} from './pipeline/record-fields.ts';
export {
  Discriminator,
  DiscriminatorKeys,
  variants,
  type Variants,
  type VariantRule,
  type VariantValues,
} from './pipeline/variants.ts';
export {
  variantResolver,
  type FieldDeclaration,
  type KeysDeclaration,
  type VariantDeclaration,
  type VariantDiscriminator,
  type VariantField,
  type VariantMember,
  type VariantMemberInfo,
  type VariantResolver,
  type VariantRules,
  type VariantValue,
} from './pipeline/variant-resolver.ts';
export { unionMembers, type HeldMember, type UnionMembers } from './types/union-members.ts';
export {
  formatOf,
  formatPrimitiveOf,
  listFormats,
  type FormatInfo,
  type FormatPrimitive,
  type FormatScalar,
} from './pipeline/rules.ts';
export {
  defineMethodInterceptor,
  type MethodCall,
  type MethodInterceptorSpec,
} from './di/method-interceptor.ts';
export {
  ruleRelations,
  type CoverOf,
  type RuleCover,
  type RuleRelations,
} from './pipeline/rule-relations.ts';
export {
  Alias,
  ClearEnv,
  Config,
  configOptionsOf,
  forkConfig,
  ConfigKey,
  OnConfigChange,
  Sealed,
  Secret,
  type ClearEnvCheck,
  type ConfigAliasOptions,
  type ConfigClass,
  type ConfigRef,
  type ConfigKeyOptions,
  type ConfigOptions,
  type SecretOptions,
} from './config/decorators.ts';
export { ConfigKeyCaseItems, type ConfigKeyCase } from './config/config-key-case.ts';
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
  type MessagingCommandTool,
  type MessagingCommandToolLeyyo,
  type MessagingReaderCommand,
  type MessagingReaderControl,
  type MessagingReaderKey,
} from './hook/messaging-commands.ts';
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
  ConnectionDirectionItems,
  type ConnectionDirection,
} from './provider/connection-direction.ts';
export {
  hub,
  type Hub,
  type HubArea,
  type HubAreaState,
  type HubChannel,
  type HubChannelState,
  type HubResync,
  type HubNeedOptions,
  type HubTopicListener,
  type HubTopicMode,
  type HubTopics,
  type HubUseOptions,
} from './hook/hub.ts';
export {
  hubSigning,
  HUB_SIGNATURE_FIELD,
  MIN_HUB_KEY_BYTES,
  type HubOpened,
  type HubRefusal,
  type HubEd25519Signature,
  type HubMacSignature,
  type HubSignature,
  type HubSigning,
  type HubSigningKeys,
} from './hook/hub-signing.ts';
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
  flattenConfig,
  type ConfigKeyReport,
  type ConfigKeyStatus,
  type ConfigEnv,
  type ConfigKeyOwner,
  type ConfigLeyyo,
  type ConfigLoadOptions,
  type ConfigSource,
} from './config/engine.ts';
export { ConfigLoadError } from './config/config-load.error.ts';
export { StartAbortedError } from './lifecycle/start-aborted.error.ts';
export { StartCheckError } from './lifecycle/start-check.error.ts';
export { ConfigValueError } from './config/config-value.error.ts';
export type {
  ChangeAccess,
  ChangeField,
  ChangeHandler,
  ChangeSection,
  ChangeStage,
  ConfigChanges,
  ConfigFieldListener,
  ConfigSectionListener,
} from './config/changes.ts';
export { InjectConfig } from './config/inject.ts';
export {
  Settings,
  SettingsEngine,
  settings,
  type SettingsLeyyo,
  type SettingsValues,
} from './config/settings.ts';
export { CommonConfig } from './config/common.config.ts';
export { deployment, type Deployment } from './config/deployment.ts';
export { EnvironmentItems, type Environment } from './config/environment.ts';
export { LogConfig } from './config/log.config.ts';
export { InputConfig } from './config/input.config.ts';
export { ExtraModeItems, type ExtraMode } from './pipeline/extra-mode.ts';
export { callLanguage, errorI18n, type CallLanguage, type ErrorI18n } from './asl/language.ts';
export {
  languagePolicy,
  type LanguagePolicy,
  type LanguagePolicyHook,
} from './asl/language-policy.ts';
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
export { CorrelationConfig } from './config/correlation.config.ts';
export { PropagationConfig } from './config/propagation.config.ts';
export {
  correlation,
  type Correlation,
  type CorrelationOptions,
  type HeaderBag,
} from './asl/correlation.ts';
export {
  propagation,
  type InboundPropagationOptions,
  type Propagation,
} from './asl/propagation.ts';
// Its module adds the budget check of the propagated fields to the start.
export { baggageBudget, type BaggageBudget, type BaggageFieldSize } from './asl/baggage-budget.ts';
export { headerAliases, type HeaderAliases } from './asl/header-aliases.ts';
export { callDeadline, type CallDeadline } from './asl/call-deadline.ts';
export { callSignal, type CallSignal } from './asl/call-signal.ts';
export { CallDeadlineError } from './asl/call-deadline.error.ts';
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
export { type LineLevel } from './log/level.ts';
export { LogLevelItems, type LogLevel } from './log/log-level.ts';
export { LogFormatItems, type LogFormat } from './log/log-format.ts';
export { type LogContext, type LogRecord } from './log/record.ts';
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
  type LogContextReader,
  type LogContextReadOptions,
  type LogSchemaOptions,
  type LogSchemaSetupOptions,
} from './log/schema.ts';
export { renderText } from './log/text.ts';
export { LogDropReport, type LogDroppedLines } from './log/drop-report.ts';
export {
  logger,
  Logger,
  RootLogger,
  type LazyFields,
  type LogFields,
  type LoggerTarget,
  type LogRules,
  type LogStatus,
  type PiiKey,
  type PiiKeySource,
} from './log/logger.ts';
export { InjectLogger } from './log/inject.ts';
export {
  BUILTIN_PROVIDER_AREAS,
  provider,
  ProviderPool,
  type ProviderAreaSpec,
  type ProviderClass,
} from './provider/pool.ts';
export { Provider } from './provider/provider.ts';
export { BaseAttach, type Attachable } from './provider/base-attach.ts';
export { ProviderSetup, type ProviderFactory } from './provider/setup.ts';
export {
  type AttachGuard,
  type AttachGuardLeyyo,
  attachGuard,
  type AttachCheck,
} from './provider/attach-guard.ts';
export {
  dataSourcePools,
  DataSourcePoolImpl,
  type DataSourceClass,
  type DataSourceItem,
  type DataSourcePool,
  type DataSourcePoolErrors,
  type DataSourcePoolLeyyo,
  type DataSourcePools,
  type DataSourcePoolSpec,
} from './provider/data-source-pool.ts';
export { createAttachWatch, type AttachWatch } from './provider/attach-watch.ts';
export { networkErrors, type NetworkErrors } from './provider/network-errors.ts';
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
export { PiiMasker, piiMasker } from './pipeline/pii-masker.ts';

// Node.js: async local storage, config sources and system values, uncaught errors.
export {
  Asl,
  asl,
  type AslCarrier,
  type AslKind,
  type ContextId,
  type RunOptions,
  type TestContextOptions,
} from './asl/asl.ts';
export {
  $leyyoAslFields,
  $leyyoAslFieldsWhere,
  aslInboundFilter,
  defineAslRules,
  type AslField,
  type AslFieldRule,
  type AslRuleSet,
  type AslRuleSetBase,
  type AslSchema,
} from './asl/rules.ts';
// The literals get their FQNs before the config is installed (its fields name them).
import './literals.ts';
import './config/install.ts';
export {
  envSource,
  deployEnvironment,
  fileSource,
  type EnvSourceOptions,
  type FileSourceOptions,
} from './config/sources.ts';
export {
  readProject,
  readSystemInfo,
  runtimeInfo,
  systemInfo,
  type RuntimeInfo,
  type SystemInfo,
  type SystemInfoValues,
} from './config/system.ts';
export { handleUncaught, $leyyoUncaughtHandler, type UncaughtOptions } from './log/uncaught.ts';
export {
  errorReportHook,
  type ErrorReportEvent,
  type ErrorReportHook,
  type ErrorReportListener,
} from './log/error-report-hook.ts';
export {
  auditSignal,
  type AuditSignal,
  type AuditSignalEvent,
  type AuditSignalListener,
} from './auth/audit-signal.ts';
export {
  revocationSignal,
  type RevocationSignal,
  type RevocationSignalListener,
  type RevokedCredential,
} from './auth/revocation-signal.ts';
export type { AuditSignalKind } from './auth/audit-signal-kind.ts';
export { AuditSignalKindItems } from './auth/audit-signal-kind.ts';

export {
  backgroundWork,
  isolateBackgroundWorkHost,
  nodeBackgroundWorkHost,
  type BackgroundWork,
  type BackgroundWorkHost,
  type BackgroundRunOptions,
  type StopWork,
} from './lifecycle/background-work.ts';
export {
  scheduledRounds,
  type ScheduledInput,
  type ScheduledReport,
  type ScheduledRound,
  type ScheduledRoundResult,
  type ScheduledRounds,
  type ScheduledTick,
} from './lifecycle/scheduled-rounds.ts';
export {
  Deprecated,
  deprecations,
  type Deprecation,
  type Deprecations,
} from './registry/deprecated.ts';
export type { DeprecatedOptions } from './registry/deprecation-marks.ts';
export { DeprecationKindItems, type DeprecationKind } from './registry/deprecation-kind.ts';
export { memberOnlyReport, type MemberOnlyReport } from './registry/member-only-report.ts';

// The resets of the singletons above, for testResets.$testRun() of a test kit.
import './registry/core-resets.ts';

// The areas of the core on the hub.
import './hook/call-endpoint.ts';
