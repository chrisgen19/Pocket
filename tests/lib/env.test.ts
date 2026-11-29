import { afterEach, describe, expect, it, vi } from 'vitest';

const VALID = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/pocket',
  BETTER_AUTH_SECRET: 'x'.repeat(32),
  BETTER_AUTH_URL: 'http://localhost:3000',
};

/**
 * Loads src/lib/env.ts with exactly these variables set. The env is read once at module
 * load, so each call gets a fresh copy of the module.
 */
const loadEnv = async (vars: Record<string, string | undefined>) => {
  vi.resetModules();
  for (const key of [
    ...Object.keys(VALID),
    'EXTENSION_IDS',
    'IOS_SHORTCUT_URL',
    'SKIP_ENV_VALIDATION',
  ]) {
    vi.stubEnv(key, vars[key]);
  }
  return (await import('@/lib/env')).env;
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('env', () => {
  it('parses a valid environment', async () => {
    const env = await loadEnv({ ...VALID, EXTENSION_IDS: 'a'.repeat(32) });
    expect(env.BETTER_AUTH_URL).toBe(VALID.BETTER_AUTH_URL);
    expect(env.EXTENSION_IDS).toEqual(['a'.repeat(32)]);
  });

  it('throws when a required secret is missing', async () => {
    await expect(loadEnv({ ...VALID, BETTER_AUTH_SECRET: undefined })).rejects.toThrow(
      /BETTER_AUTH_SECRET/,
    );
  });

  describe('with SKIP_ENV_VALIDATION=1 (Docker build stage)', () => {
    it('loads without any secrets', async () => {
      const env = await loadEnv({ SKIP_ENV_VALIDATION: '1' });
      expect(env.BETTER_AUTH_SECRET).toBeUndefined();
      expect(env.DATABASE_URL).toBeUndefined();
    });

    it('still defaults EXTENSION_IDS to an empty list, which auth.ts maps over', async () => {
      const env = await loadEnv({ SKIP_ENV_VALIDATION: '1' });
      expect(env.EXTENSION_IDS).toEqual([]);
    });
  });

  it.each([
    'true',
    '0',
    'yes',
  ])('does not skip validation for SKIP_ENV_VALIDATION=%s', async (value) => {
    await expect(loadEnv({ SKIP_ENV_VALIDATION: value })).rejects.toThrow(
      /Invalid environment variables/,
    );
  });
});
