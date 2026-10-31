import { afterEach, describe, expect, it } from 'vitest';
import {
  asl,
  callLanguage,
  ConflictError,
  DeveloperError,
  ErrorDef,
  errorTexts,
  MapErrorTextSource,
} from '@leyyo/core';

@ErrorDef({ message: 'Order {{orderId}} is locked', fqn: 'language-test.OrderLockedError' })
class OrderLockedError extends ConflictError {}

afterEach(() => {
  callLanguage.$testReset();
  errorTexts.$testReset();
});

describe('[28.1] the language of the call', () => {
  it('[28.1.1] the call sets it; the default answers when it does not', () => {
    expect(callLanguage.value).toBe('en');
    expect(callLanguage.given).toBeUndefined();
    asl.$test({}, () => {
      expect(callLanguage.value).toBe('en');
      callLanguage.set('tr-tr');
      expect(callLanguage.value).toBe('tr-TR');
      expect(callLanguage.given).toBe('tr-TR');
    });
    expect(callLanguage.value).toBe('en');
    callLanguage.setDefault('de');
    expect(callLanguage.default).toBe('de');
    expect(callLanguage.value).toBe('de');
  });

  it('[28.1.2] a malformed tag and a set outside a call are developer errors', () => {
    expect(() => {
      callLanguage.setDefault('not a tag!');
    }).toThrow(DeveloperError);
    expect(() => {
      callLanguage.set('tr');
    }).toThrow(DeveloperError);
    asl.$test({}, () => {
      expect(() => {
        callLanguage.set('x y');
      }).toThrow(DeveloperError);
    });
  });
});

describe('[28.2] error texts of the process', () => {
  it('[28.2.1] the error in the language of the call, its own message without a text', () => {
    const error = new OrderLockedError({ orderId: 7 });
    expect(errorTexts.localize(error)).toBe('Order 7 is locked');
    errorTexts.use(
      new MapErrorTextSource({
        tr: { 'language-test.OrderLockedError': '{{orderId}} numaralı sipariş kilitli' },
      }),
    );
    expect(errorTexts.source).toBeDefined();
    expect(errorTexts.localize(error)).toBe('Order 7 is locked');
    asl.$test({}, () => {
      callLanguage.set('tr-TR');
      expect(errorTexts.localize(error)).toBe('7 numaralı sipariş kilitli');
      expect(errorTexts.localize(error, 'en')).toBe('Order 7 is locked');
    });
  });
});
