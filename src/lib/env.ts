import { z } from 'zod';
import { extensionIdsSchema } from './extension-ids';

const envSchema = z.object({
  DATABASE_URL: z.string().url(),
  BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET must be at least 32 characters'),
  BETTER_AUTH_URL: z.string().url(),
  // Comma-separated list. Optional: unset means no extension gets CORS or trusted-origin access.
  EXTENSION_IDS: extensionIdsSchema,
  // Shared iCloud link of the "Save to Pocket" shortcut. Optional: unset or empty
  // hides the "Add to iPhone" button on /settings.
  IOS_SHORTCUT_URL: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z
      .string()
      .startsWith('https://www.icloud.com/shortcuts/', 'must be an iCloud shortcut link')
      .optional(),
  ),
});

type Env = z.infer<typeof envSchema>;

// The Docker build stage sets SKIP_ENV_VALIDATION=1: `next build` imports this module,
// but the build image holds no auth secrets, by design. Exactly "1", and never set at
// runtime, so a container started without its secrets still fails on first import.
const skipValidation = process.env.SKIP_ENV_VALIDATION === '1';

const loadEnv = (): Env => {
  if (skipValidation) {
    // Missing values stay undefined. EXTENSION_IDS is parsed on its own: partial() makes
    // it optional, which skips its default, and src/lib/auth.ts maps over it at import.
    return {
      ...envSchema.partial().parse(process.env),
      EXTENSION_IDS: extensionIdsSchema.parse(process.env.EXTENSION_IDS),
    } as Env;
  }
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${issues}`);
  }
  return parsed.data;
};

export const env = loadEnv();
