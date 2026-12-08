import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://despacho:despacho_dev@localhost:5432/despacho_test',
      STORAGE_DIR: './storage-test',
      AUTOMATIONS_CRON: 'false',
    },
    globalSetup: './test/global-setup.ts',
    testTimeout: 30000,
    hookTimeout: 120000,
    fileParallelism: false,
  },
});
