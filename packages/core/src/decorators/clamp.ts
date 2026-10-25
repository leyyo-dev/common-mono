/**
 * Accessor decorator: clamps the value into [min, max] on the initial and every later assignment.
 * The field must be declared with `accessor` so that assignments can be intercepted.
 */
export function Clamp(min: number, max: number) {
  if (min > max) {
    throw new RangeError(`Clamp: min (${String(min)}) must not exceed max (${String(max)})`);
  }
  const clamp = (value: number): number => Math.min(max, Math.max(min, value));
  return function <This>(
    target: ClassAccessorDecoratorTarget<This, number>,
  ): ClassAccessorDecoratorResult<This, number> {
    return {
      init: clamp,
      set(this: This, value: number): void {
        target.set.call(this, clamp(value));
      },
    };
  };
}
