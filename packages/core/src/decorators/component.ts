import { setComponentInfo } from '../metadata.ts';

type AnyClass = abstract new (...args: never[]) => unknown;

const components = new Map<string, AnyClass>();

/**
 * Class decorator: registers the class by name.
 * Registering a second class with the same name throws.
 */
export function Component(name: string) {
  return function <T extends AnyClass>(target: T, context: ClassDecoratorContext<T>): void {
    if (components.has(name)) {
      throw new Error(`Component "${name}" is already registered`);
    }
    components.set(name, target);
    setComponentInfo(context.metadata, { name });
  };
}

/** Returns the class registered under the name, if any. */
export function getComponent(name: string): AnyClass | undefined {
  return components.get(name);
}
