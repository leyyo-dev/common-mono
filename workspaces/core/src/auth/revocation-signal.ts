import { logger } from '../log/logger.ts';

/** A credential that is refused from now on, though it has not expired. */
export interface RevokedCredential {
  /** `session`: every token of the session; `token`: one token. */
  readonly kind: 'session' | 'token';
  /** The `sid` of the session (`caller.sessionId`) or the `jti` of the token. */
  readonly id: string;
}

/** Hears the credentials that were revoked. */
export interface RevocationSignalListener {
  /** The name in the log line of its failure. */
  readonly name: string;
  /** Ends what the credential keeps open in this process. Must not block; a throw is logged. */
  revoked(credential: RevokedCredential): void;
}

/**
 * Where a package tells that a session or a token was revoked, once it refuses it: `revocations` of
 * `@leyyo/security` reports, `@leyyo/websocket` closes the connections. Neither has to know the
 * other. It reaches this process only; who reports does it on every pod.
 */
export interface RevocationSignal {
  /** Adds a listener; the same one again is kept once. Returns the function that takes it off. */
  listen(listener: RevocationSignalListener): () => void;
  /** Tells every listener. Never throws: the credential is refused already. */
  report(credential: RevokedCredential): void;
}

const log = logger.named('leyyo.core.RevocationSignal');

class RevocationSignalImpl implements RevocationSignal {
  private readonly _listeners = new Set<RevocationSignalListener>();

  listen(listener: RevocationSignalListener): () => void {
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  report(credential: RevokedCredential): void {
    for (const listener of [...this._listeners]) {
      try {
        listener.revoked(credential);
      } catch (e) {
        // Never the id: whoever has it may be the one the credential was taken from.
        log.error('what a revoked credential keeps open was not ended', e, {
          listener: listener.name,
          kind: credential.kind,
        });
      }
    }
  }
}

/** Where a package tells that a session or a token was revoked: see `RevocationSignal`. */
export const revocationSignal: RevocationSignal = new RevocationSignalImpl();
