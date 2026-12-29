import { defineAslRules, type AslRuleSet } from './rules.ts';

/**
 * What every handler call knows about itself, whatever its transport. The names follow the
 * OpenTelemetry semantic conventions where they have one, so logs, metrics and traces use the
 * same words. None of the call fields is propagated: they describe the call this process runs,
 * not the ones it makes.
 * @see OpenTelemetry Semantic Conventions
 */
export interface CallHandlerFields {
  /** The handler: its host class (FQN or name) and method, e.g. `velo.OrderController.create`. */
  readonly name: string;
  /**
   * What names the call within its kind, in one text that every reader shares (the writer of
   * `createdBy` of leyyo/entity-mono, logs): written by the transport that opens the context, a
   * bounded value, never one with ids or personal data in it.
   *
   * | Kind | Source | Example |
   * | --- | --- | --- |
   * | `http` | the route pattern, with the method in front unless it is `GET` | `/users/:id`, `PUT /users`, `DELETE /users/:id` |
   * | `graphql` | the field resolved | `createOrder` |
   * | `ws` | the event of the message | `chat.send` |
   * | `grpc` | the service and the method | `orders.OrderService/Create` |
   * | `event`, `mqtt` | the destination: a topic, a queue, a subscription filter | `orders.order-created`, `meters/+/reading` |
   * | `cron` | the job | `nightly-cleanup` |
   * | `cli` | the command, when the code that opens the context writes it (none does yet) | `db migrate` |
   * | `task` | the task of `leyyo run` | `fleet.import-bikes` |
   * | `app` | the stage of the lifecycle | `bootstrap` |
   *
   * A CQRS command runs in the context of its caller and keeps the caller's source.
   */
  readonly source: string;
  /** Whether the call succeeded; written when it ends. */
  readonly isOk: boolean;
  /** The name of the error class of a failed call, e.g. `NotFoundError`; written when it ends. */
  readonly errorType: string;
  /** The HTTP-like status of a failed call (`$status` of the error, else 500). */
  readonly errorStatus: number;
}

/**
 * The running handler, written by `compileHandler`: its name when a call starts, its outcome when
 * it ends, inside the call's context, so the log line of a failed call carries it. Its `source` is
 * written by the transport (the lifecycle for `app`). Transports add their own fields in sets of
 * their own (`http`, `grpc`, `cron`...).
 */
export const callHandler: AslRuleSet<CallHandlerFields> = defineAslRules<CallHandlerFields>(
  'leyyo.core.CallHandler',
  {
    name: { type: 'leyyo.core.PlainText', attribute: 'code.function.name' },
    source: 'leyyo.core.PlainText',
    isOk: 'boolean',
    errorType: { type: 'leyyo.core.PlainText', attribute: 'error.type' },
    errorStatus: {
      type: 'leyyo.core.Integer',
      attribute: 'http.response.status_code',
      attributeKinds: ['http'],
    },
  },
);

/**
 * A message received from a broker, a pub/sub system, NATS or an IoT broker: every one of them
 * runs in an `event` context and writes these fields; a driver keeps what only it has (a Kafka
 * partition, a JetStream sequence, an MQTT QoS) in a set of its own.
 */
export interface MessagingFields {
  /** The system, e.g. `kafka`, `nats`, `redis`, `gcp-pubsub`, `aws-sns`, `mqtt`. */
  readonly system: string;
  /** Where the message came from: a topic, a subject, a queue. */
  readonly destination: string;
  /** The consumer group or subscription that received it. */
  readonly group: string;
  /** The id of the message, when the system gives one. */
  readonly messageId: string;
  /** The delivery attempt, 1 for the first one. */
  readonly attempt: number;
}

/**
 * The message of the running `event`, `queue`, `delayed` or `mqtt` context: `messaging.destination`,
 * `messaging.attempt`.
 */
export const messaging: AslRuleSet<MessagingFields> = defineAslRules<MessagingFields>(
  'leyyo.core.Messaging',
  {
    system: {
      type: 'leyyo.core.PlainText',
      kinds: ['event', 'queue', 'delayed', 'mqtt'],
      attribute: 'messaging.system',
    },
    destination: {
      type: 'leyyo.core.PlainText',
      kinds: ['event', 'queue', 'delayed', 'mqtt'],
      attribute: 'messaging.destination.name',
    },
    group: {
      type: 'leyyo.core.PlainText',
      kinds: ['event', 'queue', 'delayed', 'mqtt'],
      attribute: 'messaging.consumer.group.name',
    },
    messageId: {
      type: 'leyyo.core.PlainText',
      kinds: ['event', 'queue', 'delayed', 'mqtt'],
      attribute: 'messaging.message.id',
    },
    attempt: { type: 'leyyo.core.Integer', kinds: ['event', 'queue', 'delayed', 'mqtt'] },
  },
);

/**
 * A command run from the command line. Only the names of the given options are kept, never
 * their values: a command line may hold passwords, tokens or personal data, and everything in
 * the context can reach the logs.
 */
export interface CliCallFields {
  /** The full command, e.g. `db migrate`. */
  readonly command: string;
  /** The names of the given options, e.g. `['dry-run', 'env']`. */
  readonly options: readonly string[];
  /** Whether it runs in a terminal, not from a script or a CI. */
  readonly isInteractive: boolean;
  /** The exit code, written when the command ends. */
  readonly exitCode: number;
}

/** The command of the running `cli` context: `cliCall.command`, `cliCall.exitCode`. */
export const cliCall: AslRuleSet<CliCallFields> = defineAslRules<CliCallFields>('leyyo.core.Cli', {
  command: { type: 'leyyo.core.PlainText', kinds: ['cli'], attribute: 'process.command' },
  options: { type: 'List<leyyo.core.PlainText>', kinds: ['cli'] },
  isInteractive: { type: 'boolean', kinds: ['cli'] },
  exitCode: { type: 'leyyo.core.Integer', kinds: ['cli'], attribute: 'process.exit.code' },
});

/** The startup or shutdown of the application. */
export interface AppCallFields {
  /** The stage of the lifecycle, e.g. `bootstrap`, `running`, `draining`. */
  readonly stage: string;
}

/** The stage of the running `app` context, written by the lifecycle: `appCall.stage`. */
export const appCall: AslRuleSet<AppCallFields> = defineAslRules<AppCallFields>('leyyo.core.App', {
  stage: { type: 'leyyo.core.PlainText', kinds: ['app'] },
});
