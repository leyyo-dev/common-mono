import { transform } from 'esbuild';
import { defaultServerConditions, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// Vite 8's Oxc transformer only transforms legacy (experimentalDecorators) decorators; it leaves
// standard TC39 decorators as they are and Node cannot run them.
// So .ts files are transformed with esbuild, which supports TC39 decorators.
const tc39Decorators: Plugin = {
  name: 'leyyo:tc39-decorators',
  enforce: 'pre',
  async transform(code, id) {
    if (!id.endsWith('.ts') || id.includes('/node_modules/')) {
      return null;
    }
    const result = await transform(code, {
      loader: 'ts',
      format: 'esm',
      target: 'es2025',
      sourcemap: true,
      // Keep function and class names (FQNs and error messages rely on them).
      keepNames: true,
      sourcefile: id,
      tsconfigRaw: { compilerOptions: { verbatimModuleSyntax: true } },
    });
    return { code: result.code, map: result.map };
  },
};

export default defineConfig(({ mode }) => {
  // Default: packages resolve to their source. `--mode dist`: the built dist/ output is tested.
  const conditions =
    mode === 'dist' ? [...defaultServerConditions] : ['@leyyo/source', ...defaultServerConditions];
  return {
    oxc: false,
    plugins: [tc39Decorators],
    resolve: { conditions },
    ssr: { resolve: { conditions, externalConditions: conditions } },
    test: {
      include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
      environment: 'node',
      globals: false,
      restoreMocks: true,
      coverage: {
        provider: 'v8',
        include: ['packages/*/src/**/*.ts', 'apps/*/src/**/*.ts'],
        // Only the runnable entry point; its logic is tested through demo.ts and env.ts.
        exclude: ['apps/*/src/main.ts'],
        reporter: ['text', 'html', 'lcov'],
        thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
      },
    },
  };
});
