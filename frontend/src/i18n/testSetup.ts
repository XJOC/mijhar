import { vi } from 'vitest';

// Tests assert Arabic text. Node's own navigator would pick English once
// English is listed, so pin the browser language before any module loads.
vi.stubGlobal('navigator', { languages: ['ar'], language: 'ar' });
