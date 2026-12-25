import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, test, vi } from 'vitest';

import type { Decision, FieldState, Settings } from './api';
import { RoleDecisions } from './RoleDecisions';

let choose: (decision: Decision) => void = () => undefined;
vi.mock('./RoleChoice', () => ({
  RoleChoice: ({ onChange }: { onChange: (decision: Decision) => void }) => {
    choose = onChange;
    return null;
  },
}));
vi.mock('./LocalRevoke', () => ({ LocalRevoke: () => null }));

const onChange = vi.fn();
const onKeep = vi.fn();

function open(state: FieldState) {
  const settings: Settings = { state, revision: 1, roles: [{ id: 2, name: 'Beta', users: 1, mode: 'all', builder_only: true }] };
  renderToStaticMarkup(
    <RoleDecisions projectId={5} settings={settings} changes={new Map()} open={2}
      onOpen={vi.fn()} onChange={onChange} onKeep={onKeep} onSaved={vi.fn()} />,
  );
}

const saved: Decision = { role_id: 2, mode: 'all', builder_only: true };
const other: Decision = { role_id: 2, mode: 'none' };

beforeEach(() => vi.clearAllMocks());

test('while protected, choosing what is saved takes the change back', () => {
  open('protected');
  choose(other);
  expect(onChange).toHaveBeenCalledExactlyOnceWith(other);
  choose(saved);
  expect(onKeep).toHaveBeenCalledExactlyOnceWith(2);
  expect(onChange).toHaveBeenCalledTimes(1);
});

test.each(['legacy', 'suspended'] as const)('while %s every role is decided, also one that stays as it is', (state) => {
  open(state);
  choose(saved);
  expect(onChange).toHaveBeenCalledExactlyOnceWith(saved);
  expect(onKeep).not.toHaveBeenCalled();
});
