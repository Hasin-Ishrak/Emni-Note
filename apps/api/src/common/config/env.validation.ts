import { z } from 'zod';

/**
 * Validates the environment at boot. Only keys with rules live here; every other key
 * passes through untouched so existing `config.get<string>()` reads keep working.
 */
export const envSchema = z
  .object({
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    REDIS_URL: z.string().min(1, 'REDIS_URL is required'),
    TRUST_THRESHOLD: z
      .string()
      .trim()
      .regex(/^\d+$/, 'TRUST_THRESHOLD must be a whole number')
      .refine((value) => Number(value) >= 1 && Number(value) <= 1000, {
        message: 'TRUST_THRESHOLD must be between 1 and 1000',
      })
      .default('3'),
  })
  .passthrough();

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Record<string, unknown> {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration. ${problems}`);
  }
  return parsed.data;
}
