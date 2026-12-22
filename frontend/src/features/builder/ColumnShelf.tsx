import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useIsPhone } from '../../components/useIsPhone';
import { ColumnStrip } from './ColumnStrip';
import { ShelfBody } from './ShelfBody';
import { useColumnMenu } from './ColumnMenu';
import type { Missing } from './missing';
import type { OpenPanel } from './panelState';
import { useBuilderEnv } from './BuilderContext';

/**
 * A choice on a related column joins its table, and the column moves up into the joined group. The pressed button is
 * gone by then, so focus follows the column to where it now is.
 */
function useFollowColumn() {
  const root = useRef<HTMLDivElement>(null);
  const pending = useRef<string | null>(null);
  const { def } = useBuilderEnv();
  useEffect(() => {
    const key = pending.current;
    if (key === null || document.activeElement !== document.body) return;
    pending.current = null;
    root.current?.querySelector<HTMLElement>(`[data-column="${CSS.escape(key)}"]`)?.focus();
  }, [def]);
  return { root, follow: (key: string) => void (pending.current = key) };
}

function DesktopShelf({ onOpen, missing }: { onOpen: OpenPanel; missing: Missing[] }) {
  const [text, setText] = useState('');
  const { openKey, press, menu } = useColumnMenu(onOpen);
  const { root, follow } = useFollowColumn();
  return (
    <div ref={root} className="flex h-full min-h-0 flex-1 flex-col">
      <ShelfBody
        text={text}
        onText={setText}
        openKey={openKey}
        onPress={(item, anchor) => { follow(item.key); press(item, anchor); }}
        onOpen={onOpen}
        missing={missing}
      />
      {menu}
    </div>
  );
}

/** The columns of the question's tables beside the answer; on phones a sideways strip that opens the whole shelf. One tree per size, never drawn twice and hidden once. */
export function ColumnShelf(props: { onOpen: OpenPanel; missing: Missing[] }): ReactNode {
  return useIsPhone() ? <ColumnStrip {...props} /> : <DesktopShelf {...props} />;
}
