import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'scripts/**/*.test.ts', 'server/**/*.test.ts'],
    environment: 'node',
    // O padrão usa todos os núcleos e, junto com um editor aberto, faz o systemd-oomd matar outros apps.
    maxWorkers: 2
  }
})
