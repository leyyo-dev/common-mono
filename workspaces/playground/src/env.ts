import { DeveloperError } from '@leyyo/core';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  GREETING: z.string().min(1).default('Hello from Leyyo'),
  // Environment variables arrive as strings; converted to a number and range-checked.
  VOLUME: z.coerce.number().int().min(0).max(10).default(5),
});

/** Validated environment of the playground. */
export type Env = z.infer<typeof schema>;

/**
 * Validates the environment variables; on failure throws one error that lists every problem.
 * @throws {DeveloperError} `playground.env.invalid` with every problem in its message.
 */
export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new DeveloperError(
      'playground.env.invalid',
      `Invalid environment:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}

/** The environment of the running process, validated at startup. */
export const env: Env = parseEnv(process.env);
