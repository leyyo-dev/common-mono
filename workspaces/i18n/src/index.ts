// First: a second copy of the package fails before any of its definitions are made.
import './leyyo/guard.ts';
import { errorI18n, lifecycleExtensions, testResets } from '@leyyo/core';
import { i18n } from './i18n.ts';

// Errors are written with the texts of the files, unless the application set another source.
if (errorI18n.source === undefined) {
  errorI18n.use(i18n.errorSource);
}

// The files are read at the start, so a broken `assets/i18n` file stops the start instead of
// failing the first call that looks a text up.
lifecycleExtensions.add({
  name: 'leyyo.common-i18n.I18n',
  bootstrap: () =>
    Promise.resolve().then(() => {
      i18n.load();
    }),
  attach: () => () => undefined,
});

// In a test, the reset of the error texts of @leyyo/core forgets the source; this one takes its
// name, so it runs in its place (after the reset of the texts above) and uses the files again.
testResets.register('leyyo.core.error-i18n', () => {
  errorI18n.$testReset();
  errorI18n.use(i18n.errorSource);
});

export {
  i18n,
  type RemoteI18nSource,
  type I18nChangeOptions,
  type I18nEntries,
  type I18nOptions,
  type I18n,
} from './i18n.ts';
