import { describe, test } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { namespaceTool } from '@leyyo/core';

/** The built core: its own manifest and summary (`npm run build` first). */
const ROOT = join(import.meta.dirname, '..');
const MANIFEST = join(ROOT, 'dist', 'leyyo.manifest.json');
const SUMMARY = join(ROOT, 'dist', 'leyyo.summary.json');
const isBuilt = existsSync(MANIFEST) && existsSync(SUMMARY);

/** One read as the start did it of the manifest until 2026-12-23: exists, read, parse, two keys. */
function readOf(file: string): string | undefined {
  if (!existsSync(file)) {
    return undefined;
  }
  const json = JSON.parse(readFileSync(file, 'utf8')) as {
    namespace?: { prefix?: string };
    project?: string;
  };
  return json.namespace?.prefix ?? json.project;
}

const sizeOf = (file: string): string =>
  isBuilt ? `${String(readFileSync(file).byteLength)} B` : 'not built';

describe.skipIf(!isBuilt)(
  `what the start reads of a build: the summary (${sizeOf(SUMMARY)}) against the manifest (${sizeOf(MANIFEST)}) of @leyyo/core`,
  () => {
    test('one read', async ({ bench }) => {
      await bench.compare(
        bench('manifest: exists, read, parse', () => {
          readOf(MANIFEST);
        }),
        bench('summary: exists, read, parse', () => {
          readOf(SUMMARY);
        }),
        bench('summary: namespaceTool.lockOf', () => {
          namespaceTool.lockOf(ROOT);
        }),
      );
    });
  },
);
