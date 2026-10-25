// Records kept by the decorators on context.metadata.
// A subclass's metadata object is linked to its parent's through the prototype chain (TC39 rule).

const COMPONENT = Symbol.for('leyyo.core.component');
const TRACED = Symbol.for('leyyo.core.traced');

/** Information written by `@Component`. */
export interface ComponentInfo {
  readonly name: string;
}

type Metadata = Record<PropertyKey, unknown>;

/** Writes the `@Component` info to the class metadata. */
export function setComponentInfo(metadata: DecoratorMetadataObject, info: ComponentInfo): void {
  metadata[COMPONENT] = info;
}

/** Adds a member to the class's own list of traced members, starting from the inherited list. */
export function addTracedMember(metadata: DecoratorMetadataObject, member: string): void {
  // Only this class's own list; the parent's is read through the prototype chain.
  if (!Object.hasOwn(metadata, TRACED)) {
    const inherited = (metadata[TRACED] as readonly string[] | undefined) ?? [];
    metadata[TRACED] = [...inherited];
  }
  (metadata[TRACED] as string[]).push(member);
}

function metadataOf(target: abstract new (...args: never[]) => unknown): Metadata | undefined {
  return target[Symbol.metadata] as Metadata | undefined;
}

/** The class's `@Component` info, or `undefined`. */
export function getComponentInfo(
  target: abstract new (...args: never[]) => unknown,
): ComponentInfo | undefined {
  return metadataOf(target)?.[COMPONENT] as ComponentInfo | undefined;
}

/** Members marked with `@Trace`, including those inherited from parent classes. */
export function getTracedMembers(
  target: abstract new (...args: never[]) => unknown,
): readonly string[] {
  return (metadataOf(target)?.[TRACED] as readonly string[] | undefined) ?? [];
}
