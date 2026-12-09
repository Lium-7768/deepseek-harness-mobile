import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@': path.resolve(process.cwd(), 'src') } },
  test: {
    include: ['tests/**/*.spec.{ts,tsx}'],
    setupFiles: ['tests/support/vitest-setup.ts'],
    environment: 'node',
  },
})
