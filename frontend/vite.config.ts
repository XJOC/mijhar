import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin, type Rolldown } from 'vite';
import { defineConfig } from 'vitest/config';

import english from './src/i18n/en.json' with { type: 'json' };
import { LANGUAGES, withFallback } from './src/i18n/languages.ts';

/**
 * Serves a partial language with the English text for what it lacks, so a page
 * in it loads one file. Its own file stays partial: `just i18n` counts there.
 */
function filledLanguages(): Plugin {
  const partial = LANGUAGES.filter(({ complete }) => !complete).map(({ code }) => `/src/i18n/${code}.json`);
  return {
    name: 'filled-languages',
    enforce: 'pre',
    transform(code, id) {
      if (!partial.some((file) => id.endsWith(file))) return;
      return { code: JSON.stringify(withFallback(english, JSON.parse(code) as Record<string, string>)), map: null };
    },
  };
}

// A module that at least this many page families use travels in the one `shared` chunk.
const SHARED_BY = 5;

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
      // These are small helpers, and in chunks of their own they cost a dashboard
      // 27 more requests. What a module imports is used by at least the same
      // pages, so this chunk never brings along the plots or the editors.
      if (pages.size >= SHARED_BY) return 'shared';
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
    plugins: [filledLanguages(), react(), tailwindcss()],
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
