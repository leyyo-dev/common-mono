// @leyyo/core first: it loads the Symbol.metadata polyfill.
import { errorTexts, packageGuard } from '@leyyo/core';
import { texts } from './texts.ts';

packageGuard.register('@leyyo/common-i18n');

// Errors are written with the texts of the files, unless the application set another source.
if (errorTexts.source === undefined) {
  errorTexts.use(texts.errorSource);
}

export {
  texts,
  type RemoteTextSource,
  type TextChangeOptions,
  type TextEntries,
  type TextOptions,
  type Texts,
} from './texts.ts';
