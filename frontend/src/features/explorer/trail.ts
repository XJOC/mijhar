/** Bound the history state even for a long chain of jumps. */
export const MAX_TRAIL = 20;

interface TrailScope {
  revision: string;
  projectId: number;
}

interface TrailState extends TrailScope {
  explorerTrail: string[];
}

function tableStep(step: unknown, projectId: number): boolean {
  const prefix = `/data/${String(projectId)}/`;
  if (typeof step !== 'string' || !step.startsWith(prefix)) return false;
  const name = step.slice(prefix.length).split('?', 1)[0];
  return !!name && !/[/\\#\s]/.test(name) && !/^(?:\.|%2e){1,2}$/i.test(name);
}

/** A direct link starts empty. A rejected jump also invalidates its URL parameters. */
export function readTrail(state: unknown, scope: TrailScope | null): string[] | null {
  if (typeof state !== 'object' || state === null) return [];
  if (!('explorerTrail' in state)) return 'revision' in state || 'projectId' in state ? null : [];
  if (!scope?.revision || !('revision' in state) || state.revision !== scope.revision ||
      !('projectId' in state) || state.projectId !== scope.projectId) return null;
  const trail: unknown = state.explorerTrail;
  if (!Array.isArray(trail) || trail.length > MAX_TRAIL) return null;
  for (const step of trail) {
    if (!tableStep(step, scope.projectId)) return null;
  }
  return trail;
}

export function pushTrail(trail: string[], here: string, scope: TrailScope): TrailState {
  return { ...scope, explorerTrail: [...trail, here].slice(-MAX_TRAIL) };
}

export function popTrail(trail: string[], scope: TrailScope): { to: string; state: TrailState } | null {
  const to = trail.at(-1);
  return to === undefined ? null : { to, state: { ...scope, explorerTrail: trail.slice(0, -1) } };
}
