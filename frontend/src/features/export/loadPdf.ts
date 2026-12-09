/**
 * The PDF code, fetched the first time "PDF" is pressed: takumi-pdf and its
 * WebAssembly are about 2 MB, and nobody who never exports should wait for
 * them (PROJECT_PLAN section 3).
 */
export function loadPdf() {
  return import('./pdf/job');
}
