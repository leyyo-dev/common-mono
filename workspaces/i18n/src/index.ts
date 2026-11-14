// First: a second copy of the package fails before any of its definitions are made.
import './guard.ts';
import { errorTexts, testResets } from '@leyyo/core';
import { texts } from './texts.ts';

// Errors are written with the texts of the files, unless the application set another source.
if (errorTexts.source === undefined) {
  errorTexts.use(texts.errorSource);
}

// In a test, the reset of the error texts of @leyyo/core forgets the source; this one takes its
// name, so it runs in its place (after the reset of the texts above) and uses the files again.
testResets.register('leyyo.core.error-texts', () => {
  errorTexts.$testReset();
  errorTexts.use(texts.errorSource);
});

export {
  texts,
  type RemoteTextSource,
  type TextChangeOptions,
  type TextEntries,
  type TextOptions,
  type Texts,
} from './texts.ts';
