import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import type { BuilderDef } from '../../api/builder';
import { ApiError } from '../../api/client';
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

/** The tables as they are asked for, in one of the states of the asking. */
export function schemaQuery(state: 'ready' | 'loading' | 'failed', schema: Schema = shopSchema()): UseQueryResult<Schema> {
  // Only the fields the view reads; the rest of a query result is not needed to draw it.
  return {
    isPending: state === 'loading',
    isError: state === 'failed',
    data: state === 'ready' ? schema : undefined,
    error: state === 'failed' ? new ApiError(503, 'source_unreachable') : null,
    refetch: () => Promise.resolve({}),
  } as unknown as UseQueryResult<Schema>;
}

/** The builder's surroundings for a part drawn on its own. */
export function inBuilder(def: BuilderDef, children: ReactNode, over: Partial<BuilderEnv> = {}, schema: Schema = shopSchema()) {
  const env: BuilderEnv = { def, schema, labels: buildLabelIndex(shopLabels, schema), projectId: 1, filters: [], admin: true, ...over };
  return <BuilderEnvProvider value={env}>{children}</BuilderEnvProvider>;
}
