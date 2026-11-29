import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: './test/global-setup.ts',
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://artis:artis@localhost:5432/artis_test?schema=public',
      JWT_SECRET: 'test-secret-0123456789abcdef0123456789abcdef',
    },
    fileParallelism: false,
    testTimeout: 20000,
  },
});
