/*
 * Arrange mode, loaded when someone who builds there enters it. It draws its own title row, toolbar and end column, and tells
 * the board, which stays as it was, where each card now goes (see store.ts).
 */
import { useCallback, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import type { DashboardView, Layout, Tab, Widget } from '../../../api/types';
import { ArrangeTitle, ArrangeToolbar, BottomBar, EmptyArrange, SaveBanner, type ChromeProps } from './ArrangeChrome';
import { ArrangePanel } from './ArrangePanel';
import { buildLook } from './boardLook';
import { boxesOf, changedCount } from './placement';
import type { LookStore } from './store';
import { useAnnounce } from './useAnnounce';
import { useCardKeys } from './useCardKeys';
import { useFrames } from './useFrames';
import { useGestures } from './useGestures';
import { useSaveArrangement } from './useSaveArrangement';
import { useSession } from './useSession';
import { speakerOf } from './useSpeaker';

export interface ArrangeModeProps {
  dashboard: DashboardView;
  tab: Tab | null;
  /** The saved cards of the open tab, in board order. */
  widgets: readonly Widget[];
  layout: Layout;
  store: LookStore;
  /** The end column, where the map and the card list go. */
  asideHost: HTMLElement | null;
  onLeave: (saved: boolean) => void;
  /** Starts the visit over on the dashboard as it is now. */
  onReload: () => void;
}

/** The session, the pointer and the keys, and the board they redraw. */
function useArrangement({ widgets, layout, store, plan, locked }: Pick<ArrangeModeProps, 'widgets' | 'layout' | 'store'> & { plan: boolean; locked: boolean }) {
  const { session, act, latest } = useSession(() => boxesOf(widgets));
  const { message, announce } = useAnnounce();
  const speaker = speakerOf({ widgets, act, latest, announce, locked });
  const dragged = useCallback(() => (latest().held?.how === 'drag' ? (latest().held?.id ?? null) : null), [latest]);
  const { settled, keepFocus } = useFrames(dragged);
  const gestures = useGestures(speaker, session, locked);
  const keyDown = useCardKeys(speaker, keepFocus, locked);
  const actions = { ...gestures, keyDown, chooseCell: speaker.moveTo, chooseBlock: speaker.choose };

  // After every render: the actions close over this render, and the board must call the newest ones.
  useLayoutEffect(() => store.set(buildLook({ session, widgets, plan, layout, actions, settled })));
  useLayoutEffect(() => () => store.set(null), [store]);

  return { session, speaker, actions, message };
}

export default function ArrangeMode({ dashboard, tab, widgets, layout, store, asideHost, onLeave, onReload }: ArrangeModeProps) {
  const [plan, setPlan] = useState(false);
  const saver = useSaveArrangement(dashboard.id, tab?.id ?? null, onReload);
  const locked = saver.pending;
  const { session, speaker, actions, message } = useArrangement({ widgets, layout, store, plan, locked });
  const changes = changedCount(session.base, session.boxes);
  const state = saver.stateFor(session.boxes);

  const save = () => saver.save(speaker.act({ type: 'drop' }).boxes, { onSuccess: () => onLeave(true) });
  const chrome: ChromeProps = {
    save: state,
    changes,
    canUndo: session.history.length > 0 && session.held === null && !locked,
    onUndo: speaker.undo,
    onSave: save,
    onCancel: () => onLeave(false),
  };

  return (
    <>
      <ArrangeTitle dashboard={dashboard} tab={tab} {...chrome} />
      <ArrangeToolbar plan={plan} onPlan={setPlan} canUndo={chrome.canUndo} onUndo={speaker.undo} />
      <SaveBanner save={state} onRetry={save} />
      {widgets.length === 0 && <EmptyArrange dashboard={dashboard} tab={tab} />}
      <p aria-live="assertive" className="sr-only">
        <span key={message.count}>{message.text}</span>
      </p>
      <BottomBar {...chrome} />
      {asideHost !== null &&
        createPortal(
          <ArrangePanel
            widgets={widgets}
            session={session}
            actions={actions}
            onPick={(id) => speaker.choose(speaker.latest().selected === id ? null : id)}
            onSize={speaker.size}
            onMatch={speaker.match}
          />,
          asideHost,
        )}
    </>
  );
}
