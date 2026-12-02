// A process of its own for the tests of the inherited Node.js options: runs `Report.options` in a
// worker without the `execArgv` option and prints what the worker answered.
import { isolated } from '@leyyo/core';
import type { Report } from './report.ts';

const report = isolated.entry<Report>(
  'isolated-test.Report',
  new URL('./report.ts', import.meta.url),
);
process.stdout.write(JSON.stringify(await report.run('options', [])));
