import { createContext, useContext } from 'react';

import type { BuilderDef } from '../../api/builder';
import type { DashboardFilter, FilterValues, Schema } from '../../api/types';
import type { LabelIndex } from './labels';

/** What every part of the question steps reads: the schema, the admin's names, the dashboard's filters. */
export interface BuilderEnv {
  def: BuilderDef;
  schema: Schema;
  labels: LabelIndex;
  filters: readonly DashboardFilter[];
  projectId: number;
  /** The admin suggests values with SQL; anyone else with a question. */
  admin: boolean;
  limited?: boolean;
  /** The result names a saved question opened with. */
  kept?: readonly string[];
  values?: FilterValues | undefined;
  onDef?: (next: BuilderDef) => void;
}

const Env = createContext<BuilderEnv | null>(null);

export const BuilderEnvProvider = Env.Provider;

export function useBuilderEnv(): BuilderEnv {
  const env = useContext(Env);
  if (env === null) {
    throw new Error('useBuilderEnv outside the question builder');
  }
  return env;
}

/** Which choice is lit: its pill and its lines of SQL light together. A key is `condition:2`, `table` and so on. */
export interface LinkState {
  lit: string | null;
  setLit: (key: string | null) => void;
}

const Link = createContext<LinkState>({ lit: null, setLit: () => undefined });

export const LinkProvider = Link.Provider;

export function useLink(): LinkState {
  return useContext(Link);
}
