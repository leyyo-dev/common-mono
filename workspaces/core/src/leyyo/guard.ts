// First: a second copy fails before its modules define anything (see copy-check.ts).
import '../registry/copy-check.ts';
import { packageGuard } from '../registry/package-guard.ts';

packageGuard.register('@leyyo/core', import.meta.url);
