import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

// DEV_API_PROXY lets two worktrees run their own server and dev site side by
// side: each points its dev site at its own server port.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'DEV_');
  return {
    plugins: [react(), tailwindcss()],
    // Keep the entry's static imports together. Grouping lazy pages as well
    // would make unrelated routes fetch their shared dependencies up front.
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: { groups: [{ name: 'startup', test: /\/src\/main\.tsx$/ }] },
        },
      },
    },
    test: {
      setupFiles: ['./src/i18n/testSetup.ts'],
    },
    server: {
      proxy: {
        '/api': env.DEV_API_PROXY ?? 'http://127.0.0.1:8080',
        // The tab icon of an identity without a square logo is drawn by the server.
        '/identity-icon.svg': env.DEV_API_PROXY ?? 'http://127.0.0.1:8080',
      },
    },
  };
});
