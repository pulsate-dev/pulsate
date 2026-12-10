import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      include: ['pkg/**/*.ts'],
      exclude: [
        ...configDefaults.exclude,
        'build/**',
        'pkg/adaptors/prisma/**',
        'pkg/adaptors/prisma.ts',
        'pkg/adaptors/valkey.ts',
        'pkg/**/type.ts',
        'pkg/**/mod.ts',
        'pkg/**/adaptor/logger.ts',
        'pkg/**/testData/**',
        'pkg/**/router.ts',
        'pkg/notification/routes.ts',
        'pkg/**/adaptor/presenter/**',
        'pkg/**/adaptor/validator/**',
      ],
      reporter: ['text', 'json', 'html', 'lcov'],
    },
    testTimeout: 2 * 60 * 1000,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          exclude: [...configDefaults.exclude, 'build/**', 'tests/**'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          globalSetup: ['tests/integration/globalSetup.ts'],
          setupFiles: ['tests/integration/setup.ts'],
          // All test files share one database, so they must not run concurrently.
          fileParallelism: false,
          env: {
            // FIXME: Remove after #2014, which makes Prisma the only repository implementation.
            NODE_ENV: 'production',
            // Must match compose.yaml and the ports in compose.test.yaml.
            DATABASE_URL:
              'postgresql://pulsate:pulsate_db_pass@localhost:54329/pulsate?schema=public',
            VALKEY_REDIS_HOST: 'localhost',
          },
        },
      },
    ],
  },
});
