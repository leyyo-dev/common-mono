import { defineLeyyoConfig } from '../../vitest.shared.ts';

export default defineLeyyoConfig({
  include: ['test/**/*.test.ts'],
  coverage: ['src/**/*.ts'],
  // Only the runnable entry point; its logic is tested through demo.ts and env.ts.
  coverageExclude: ['src/main.ts'],
});
