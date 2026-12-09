/**
 * Where "a question from this table" opens: the card editor's new-card page,
 * with the project and the table chosen. A plain address, so the explorer
 * carries none of the builder's code.
 */
export function builderPath(projectId: number, table: string): string {
  return `/editor/new?project=${String(projectId)}&table=${encodeURIComponent(table)}`;
}
