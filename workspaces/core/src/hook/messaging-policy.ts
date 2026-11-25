import { DeveloperError } from '../errors/base.error.ts';
import { systemInfo } from '../config/system.ts';
import { developerWarnings } from '../log/developer-warnings.ts';
import type { MessagingRole } from './messaging-role.ts';

/**
 * The policy of a messaging target, written in code next to its declaration, usually in the
 * `{name}-types` package of its owner as a plain object (those packages have no `@leyyo/core`):
 * who owns it, who may write and read it, whether its messages are sensitive (`docs/hooks.md`,
 * section 7.2). It travels with the endpoint reports, and a reader or writer declared in code
 * outside `access` is refused as a developer error (a guardrail; the broker's ACLs are the
 * protection).
 */
export interface MessagingPolicy {
  /** The topic, queue, channel or filter. */
  readonly target: string;
  /** The service that owns it; it may always write. */
  readonly owner: string;
  /** The services that may write and read; without a list, any service. */
  readonly access?: {
    readonly writers?: readonly string[];
    readonly readers?: readonly string[];
  };
  /** Its messages are never shown (a central application shows only that they exist). */
  readonly isSensitive?: boolean;
  /** A word to group targets in a central application: `order`, `payment`. */
  readonly category?: string;
}

/** A target given by its name or by its policy. */
export type MessagingTarget = string | MessagingPolicy;

/** Checks the policies of messaging targets; the bases of the messaging areas call it. */
export interface MessagingPolicyTool {
  /** The name of a target given by its name or by its policy. */
  nameOf(target: MessagingTarget): string;
  /** The policy of a target, `undefined` for a plain name. */
  policyOf(target: MessagingTarget): MessagingPolicy | undefined;
  /**
   * Whether the service (this one by default) may take the role; `true` without a policy.
   * Also `true` when the service has no name (`systemInfo.serviceName` is `undefined`: no
   * package.json found, as in a script or a REPL), on purpose: an unnamed process cannot be matched
   * against `access`, and refusing it would refuse every listed target to it. The policy is a
   * guardrail for named services; the broker's ACLs are the protection.
   */
  isAllowed(policy: MessagingPolicy | undefined, role: MessagingRole, service?: string): boolean;
  /**
   * Refuses a reader or a writer declared in code (a subscribe, a `@Publish`) that the policy does
   * not allow; a service without a name is never refused (see `isAllowed`).
   * @throws {DeveloperError} `leyyo.core.messaging.not-allowed`.
   */
  checkDeclared(area: string, target: MessagingTarget, role: MessagingRole): void;
  /**
   * Warns once per target and role about a message written or read at run time that the policy
   * does not allow; the message still goes (dropping it would do more harm).
   */
  warnUsed(area: string, target: MessagingTarget, role: MessagingRole): void;
  /** Forgets the warnings given. Only for tests. */
  $testReset(): void;
}

class MessagingPolicyToolImpl implements MessagingPolicyTool {
  private readonly _warned = new Set<string>();

  nameOf(target: MessagingTarget): string {
    return typeof target === 'string' ? target : target.target;
  }

  policyOf(target: MessagingTarget): MessagingPolicy | undefined {
    return typeof target === 'string' ? undefined : target;
  }

  isAllowed(
    policy: MessagingPolicy | undefined,
    role: MessagingRole,
    service: string | undefined = systemInfo.serviceName,
  ): boolean {
    if (policy === undefined || service === undefined) {
      return true;
    }
    if (role === 'writer' && service === policy.owner) {
      return true;
    }
    const list = role === 'writer' ? policy.access?.writers : policy.access?.readers;
    return list === undefined || list.includes(service);
  }

  checkDeclared(area: string, target: MessagingTarget, role: MessagingRole): void {
    const policy = this.policyOf(target);
    if (this.isAllowed(policy, role) || policy === undefined) {
      return;
    }
    const service = systemInfo.serviceName ?? 'unknown';
    const list = role === 'writer' ? 'writers' : 'readers';
    throw new DeveloperError(
      'leyyo.core.messaging.not-allowed',
      `${service} is not among the ${list} of ${policy.target}`,
      {
        area,
        target: policy.target,
        role,
        service,
        owner: policy.owner,
        hint: `The policy of ${policy.target}, kept by its owner ${policy.owner}, names the services that may ${role === 'writer' ? 'write' : 'read'} it; a service outside it would ${role === 'writer' ? 'write messages nobody expects' : 'read messages it was not meant to see'}.`,
        fix: `Ask the owner ${policy.owner} to add ${service} to access.${list} of ${policy.target} in its types package, or stop ${role === 'writer' ? 'writing' : 'reading'} it here.`,
      },
    );
  }

  warnUsed(area: string, target: MessagingTarget, role: MessagingRole): void {
    const policy = this.policyOf(target);
    if (policy === undefined || this.isAllowed(policy, role)) {
      return;
    }
    const key = `${area}\u0000${policy.target}\u0000${role}`;
    if (!this._warned.has(key)) {
      this._warned.add(key);
      developerWarnings.warn(
        'leyyo.core.messaging.policy.outside',
        `${area} ${role === 'writer' ? 'writes' : 'reads'} ${policy.target} outside its policy`,
        {
          area,
          target: policy.target,
          role,
          owner: policy.owner,
          hint: `The policy of ${policy.target}, kept by its owner ${policy.owner}, does not name this service as a ${role}.`,
          fix: `Ask the owner ${policy.owner} to add this service to the policy of ${policy.target} in its types package, or stop using it here.`,
        },
      );
    }
  }

  $testReset(): void {
    this._warned.clear();
  }
}

/** Checks the policies of messaging targets (`docs/hooks.md`, section 7.2). */
export const messagingPolicyTool: MessagingPolicyTool = new MessagingPolicyToolImpl();
