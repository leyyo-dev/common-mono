import { asl, token } from '@leyyo/core';
import { FQN } from './leyyo/namespace.ts';

/** The headers the call's packages asked for, by name; the last value of a name wins. */
const BAG = token<Map<string, string>>(FQN.of('AnswerHeaders'), { snapshot: 'omit' });

/**
 * Headers for the answer of a call whose transport gives its handlers no `HTTP_RESPONSE`: GraphQL
 * over HTTP runs many resolvers in one answer, so it gives none (a resolver's status, content
 * type or cookie has no answer of its own), but a header a package writes for every counted call
 * (`RateLimit` and `RateLimit-Policy` of `@leyyo/caller-limit`) still belongs on its answer.
 * The transport opens a bag in the call before its handlers run (`open`), a package writes into
 * it when it finds no `HTTP_RESPONSE` (`set`), and the transport sends what is in it (`read`).
 * Without an open bag `set` writes nothing: an HTTP route has its `HTTP_RESPONSE`, and a call of
 * another transport has no answer headers.
 */
export interface HttpAnswerHeaders {
  /** Opens an empty bag in the active call; a second `open` in the same call keeps the first. */
  open(): void;
  /** Whether the active call has an open bag, so a package makes its headers only then. */
  readonly isOpen: boolean;
  /** Writes a header into the bag of the active call; whether a bag was open. */
  set(name: string, value: string): boolean;
  /** The headers written into the bag of the active call, empty when none was open. */
  read(): Readonly<Record<string, string>>;
}

class HttpAnswerHeadersImpl implements HttpAnswerHeaders {
  open(): void {
    if (asl.isActive && asl.find(BAG) === undefined) {
      asl.set(BAG, new Map());
    }
  }

  get isOpen(): boolean {
    return asl.find(BAG) !== undefined;
  }

  set(name: string, value: string): boolean {
    const bag = asl.find(BAG);
    bag?.set(name, value);
    return bag !== undefined;
  }

  read(): Readonly<Record<string, string>> {
    const bag = asl.find(BAG);
    return bag === undefined ? {} : Object.fromEntries(bag);
  }
}

/** The answer headers of the active call, for a transport without `HTTP_RESPONSE`. */
export const httpAnswerHeaders: HttpAnswerHeaders = new HttpAnswerHeadersImpl();
