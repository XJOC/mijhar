import type { Project } from '../../../api/types';
import { engineLabel } from '../../workspace/data/dataModel';

/** The engine and where it is reached: a host and its port, or the variable that holds the address. */
export function projectAddress({ kind, connection, env_url_key }: Project): string {
  const place = connection === null ? env_url_key : `${connection.host}:${String(connection.port)}`;
  return [engineLabel(kind), place].filter(Boolean).join(' · ');
}
