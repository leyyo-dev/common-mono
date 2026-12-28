// First: a second copy of the package fails before any of its definitions are made.
import './leyyo/guard.ts';
import { errorTexts, lifecycleExtensions, testResets } from '@leyyo/core';
import { texts } from './texts.ts';

// Errors are written with the texts of the files, unless the application set another source.
if (errorTexts.source === undefined) {
  errorTexts.use(texts.errorSource);
}

// The files are read at the start, so a broken `assets/i18n` file stops the start instead of
// failing the first call that looks a text up.
lifecycleExtensions.add({
  name: 'leyyo.common-i18n.Texts',
  bootstrap: () =>
    Promise.resolve().then(() => {
      texts.load();
    }),
  attach: () => () => undefined,
});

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
