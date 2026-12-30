import { logger } from '../log/logger.ts';
import { testResets } from '../registry/test-resets.ts';
import type { AuditSignalKind } from './audit-signal-kind.ts';

/** Something a package did that an audit trail keeps. Ids and names only, never a value. */
export interface AuditSignalEvent {
  /** What was done, in dot case: `user.sign-in`, `config.change`. */
  readonly action: string;
  readonly kind: AuditSignalKind;
  /** Who did it, where the running call does not know it yet (a sign-in). */
  readonly user?: string;
  /** What it was done to: `{ entity: 'user', id }`. */
  readonly records?: readonly { readonly entity: string; readonly id: string }[];
  /** What did it: `passport.google`. */
  readonly target?: string;
  /** The names of what was changed. */
  readonly fields?: readonly string[];
  /** Why, as the one who did it said. */
  readonly reason?: string;
  /** The error it ended with; missing when it succeeded. */
  readonly error?: unknown;
}

/** Takes the events of `auditSignal`. */
export interface AuditSignalListener {
  /** The name in the log line of its failure. */
  readonly name: string;
  /** Takes one event, inside the call it happened in. Must not block; a throw is logged. */
  report(event: AuditSignalEvent): void;
}

/**
 * Where the packages of leyyo tell what an audit trail keeps, without knowing who keeps it:
 * `@leyyo/security-audit` listens. An application records with `audit` of that package.
 */
export interface AuditSignal {
  /** Whether somebody listens. */
  readonly isOn: boolean;
  /** Adds a listener; the same one again is kept once. Returns the function that takes it off. */
  listen(listener: AuditSignalListener): () => void;
  /** Hands an event to every listener. Never throws: what is told already happened. */
  report(event: AuditSignalEvent): void;
  /** Back to no listeners. Only for tests. */
  $testReset(): void;
}

const log = logger.named('leyyo.core.AuditSignal');

class AuditSignalImpl implements AuditSignal {
  private readonly _listeners = new Set<AuditSignalListener>();

  get isOn(): boolean {
    return this._listeners.size > 0;
  }

  listen(listener: AuditSignalListener): () => void {
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  report(event: AuditSignalEvent): void {
    for (const listener of [...this._listeners]) {
      try {
        listener.report(event);
      } catch (e) {
        log.error('an audit event was not taken', e, {
          listener: listener.name,
          action: event.action,
        });
      }
    }
  }

  $testReset(): void {
    this._listeners.clear();
  }
}

/** Where the packages of leyyo tell what an audit trail keeps: see `AuditSignal`. */
export const auditSignal: AuditSignal = new AuditSignalImpl();

// Back to the start in a test: testResets.$testRun().
testResets.register('leyyo.core.audit-signal', () => {
  auditSignal.$testReset();
});
