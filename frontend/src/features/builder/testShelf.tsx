import type { ReactNode } from 'react';

import type { BuilderDef } from '../../api/builder';
import type { Schema } from '../../api/types';
import { BuilderEnvProvider, type BuilderEnv } from './BuilderContext';
import { buildLabelIndex } from './labels';
import { shopSchema } from './testSchema';

export const shopLabels = {
  tables: [
    { name: 'orders', label: 'Shop orders', columns: [{ name: 'total', label: 'Order amount' }] },
    { name: 'customers', label: 'Shop customers', columns: [{ name: 'city', label: 'Home city' }] },
  ],
};

/** The builder's surroundings for a part drawn on its own. */
export function inBuilder(def: BuilderDef, children: ReactNode, over: Partial<BuilderEnv> = {}, schema: Schema = shopSchema()) {
  const env: BuilderEnv = { def, schema, labels: buildLabelIndex(shopLabels, schema), projectId: 1, filters: [], admin: true, ...over };
  return <BuilderEnvProvider value={env}>{children}</BuilderEnvProvider>;
}
