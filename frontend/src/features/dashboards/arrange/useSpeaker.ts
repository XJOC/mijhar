/* Changes to the session, each said in the live region as it happens. */
import type { Widget } from '../../../api/types';
import { t, type MessageKey } from '../../../i18n';
import { isKpiLike } from '../cardKind';
import { cardListTitle } from '../../editor/cardLabels';
import type { Patch, Cell } from './placement';
import type { Session, SessionAction } from './session';
import { describeCard, placeWords } from './words';

export interface Speaker {
  act: (action: SessionAction) => Session;
  latest: () => Session;
  /** A sentence of its own. */
  tell: (key: MessageKey) => void;
  /** A sentence about one card, which names its place and size now. */
  say: (id: number, key?: MessageKey) => void;
  choose: (id: number | null) => void;
  size: (id: number, patch: Patch) => void;
  match: (id: number) => void;
  /** Moves the chosen card to a free cell: the two-click path. */
  moveTo: (cell: Cell) => void;
  undo: () => void;
}

interface SpeakerInput {
  widgets: readonly Widget[];
  act: Speaker['act'];
  latest: Speaker['latest'];
  announce: (text: string) => void;
  /** A save is in flight, so nothing changes. */
  locked: boolean;
}

export function speakerOf({ widgets, act, latest, announce, locked }: SpeakerInput): Speaker {
  const find = (id: number) => ({
    widget: widgets.find((item) => item.id === id),
    box: latest().boxes.find((item) => item.id === id),
  });
  const say: Speaker['say'] = (id, key) => {
    const { widget, box } = find(id);
    if (widget !== undefined && box !== undefined) {
      const card = describeCard(cardListTitle(widget), widget, box);
      announce(key === undefined ? card : t(key).replace('{card}', card));
    }
  };
  return {
    act,
    latest,
    say,
    tell: (key) => announce(t(key)),
    choose: (id) => {
      act({ type: 'select', id });
      if (id !== null) {
        say(id);
      }
    },
    size: (id, patch) => {
      if (!locked) {
        act({ type: 'change', id, patch });
        say(id);
      }
    },
    match: (id) => {
      if (locked) return;
      const ids = new Set(widgets.filter((item) => isKpiLike(item.chart_type)).map((item) => item.id));
      act({ type: 'match', id, ids });
      announce(t('arrange.matched'));
    },
    moveTo: (cell) => {
      const id = latest().selected;
      if (locked || id === null) {
        return;
      }
      act({ type: 'change', id, patch: cell });
      const { widget, box } = find(id);
      if (widget !== undefined && box !== undefined) {
        announce(`${cardListTitle(widget)}: ${placeWords(box)}`);
      }
    },
    undo: () => {
      const { held, history } = latest();
      if (!locked && held === null && history.length > 0) {
        act({ type: 'undo' });
        announce(t('arrange.announce_undo'));
      }
    },
  };
}
