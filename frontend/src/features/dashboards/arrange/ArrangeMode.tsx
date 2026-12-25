/*
 * Arrange mode, loaded when someone who builds there enters it. It draws its own title row, toolbar and end column, and tells
 * the board, which stays as it was, where each card now goes (see store.ts).
 */
import { useCallback, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

import type { DashboardView, Layout, Tab, Widget } from '../../../api/types';
import { t } from '../../../i18n';
import { ArrangeTitle, ArrangeToolbar, BottomBar, EmptyArrange, InlineToolbar, SaveBanner, type ChromeProps } from './ArrangeChrome';
import { ArrangePanel } from './ArrangePanel';
import { buildLook, KEYS_ID } from './boardLook';
import { MatchWidths } from './MatchWidths';
import { boxesOf, changedCount, type Cell } from './placement';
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
  inline: boolean;
  onLeave: (saved: boolean) => void;
  /** Starts the visit over on the dashboard as it is now. */
  onReload: () => void;
}

// Board and map slots also carry a hit-target width. Only the coordinates belong to the move.
export function slotPosition({ col, row }: Cell): Cell {
  return { col, row };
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
  const actions = {
    ...gestures,
    keyDown,
    chooseCell: (cell: Cell) => speaker.moveTo(slotPosition(cell)),
    chooseBlock: speaker.choose,
  };

  // After every render: the actions close over this render, and the board must call the newest ones.
  useLayoutEffect(() => store.set(buildLook({ session, widgets, plan, layout, actions, settled })));
  useLayoutEffect(() => () => store.set(null), [store]);

  return { session, speaker, actions, message };
}

// A hidden map would lay out a second copy of every card on each pointer move.
const PHONE = '(width < 761px)';

function watchPhone(notify: () => void) {
  const query = window.matchMedia(PHONE);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
}

export default function ArrangeMode({ dashboard, tab, widgets, layout, store, asideHost, inline, onLeave, onReload }: ArrangeModeProps) {
  const [plan, setPlan] = useState(false);
  const phone = useSyncExternalStore(watchPhone, () => window.matchMedia(PHONE).matches, () => false);
  const showMap = !inline || phone;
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
      <div className={inline ? 'sticky top-0 z-10 flow-root bg-page max-phone:static' : 'contents'}>
        <ArrangeTitle dashboard={dashboard} tab={tab} {...chrome} />
        {!showMap ? (
          <InlineToolbar
            selected={session.boxes.find((box) => box.id === session.selected)}
            onSize={speaker.size}
            locked={locked}
            canUndo={chrome.canUndo}
            onUndo={speaker.undo}
          >
            <MatchWidths widgets={widgets} session={session} onMatch={speaker.match} />
          </InlineToolbar>
        ) : (
          <ArrangeToolbar plan={plan} onPlan={setPlan} canUndo={chrome.canUndo} onUndo={speaker.undo} />
        )}
        <SaveBanner save={state} onRetry={save} />
      </div>
      {widgets.length === 0 && <EmptyArrange dashboard={dashboard} tab={tab} />}
      <p aria-live="assertive" className="sr-only">
        <span key={message.count}>{message.text}</span>
      </p>
      <BottomBar {...chrome} />
      {!showMap && <span className="sr-only" id={KEYS_ID}>{t('arrange.announce_enter')}</span>}
      {showMap && asideHost !== null &&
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
