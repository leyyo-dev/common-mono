import { addTracedMember } from '../metadata.ts';

/** One recorded call of a traced method. */
export interface TraceEntry {
  readonly member: string;
  readonly args: readonly unknown[];
}

/** Method decorator: appends every call to the given list and records the method in the metadata. */
export function Trace(log: TraceEntry[]) {
  return function <This, Args extends unknown[], Return>(
    method: (this: This, ...args: Args) => Return,
    context: ClassMethodDecoratorContext<This, (this: This, ...args: Args) => Return>,
  ): (this: This, ...args: Args) => Return {
    const member = String(context.name);
    addTracedMember(context.metadata, member);
    return function (this: This, ...args: Args): Return {
      log.push({ member, args });
      return method.call(this, ...args);
    };
  };
}
