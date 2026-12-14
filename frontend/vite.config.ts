import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv, type Rolldown } from 'vite';
import { defineConfig } from 'vitest/config';

// Keep dashboard modules together only when the same page families use
// them. The dashboard editor edits layout without rendering the card plots.
function boardChunks(): Rolldown.CodeSplittingGroup {
  const groups = new Map<string, string>();
  return {
    debugName: 'board',
    test: /\/src\//,
    includeDependenciesRecursively: false,
    name(id, ctx) {
      const seen = new Set([id]);
      const pages = new Set<string>();
      // Follow static imports back to page boundaries. Never follow a dynamic
      // edge, which would make the dashboard fetch its optional charts and tools.
      for (const file of seen) {
        const info = ctx.getModuleInfo(file);
        if (!info || info.isEntry) return;
        if (info.dynamicImporters.length > 0) {
          if (file.endsWith('/DashboardScreen.tsx')) pages.add('board');
          else if (file.endsWith('/DashboardEditorPage.tsx')) pages.add('layout');
          else if (/(Page|Panel)\.tsx$/.test(file)) pages.add(file.slice(0, file.lastIndexOf('/')));
        }
        for (const parent of info.importers) seen.add(parent);
      }
      if (!pages.has('board')) return;
      const key = [...pages].sort().join(',');
      if (!groups.has(key)) groups.set(key, `board${String(groups.size)}`);
      return groups.get(key);
    },
  };
}

// DEV_API_PROXY lets two worktrees run their own server and dev site side by
// side: each points its dev site at its own server port.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'DEV_');
  return {
    plugins: [react(), tailwindcss()],
    // The entry takes precedence over any page that shares its imports.
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [{ name: 'startup', test: /\/src\/main\.tsx$/, priority: 10 }, boardChunks()],
          },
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
