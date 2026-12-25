import { Icon } from '../../components/icons';
import { MENU_ROW, MENU_ROW_TALL } from '../../components/menu';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import type { BoardPreview } from './boardJump';
import { fill } from './drill';

export type BoardLinkState =
  | { kind: 'loading' | 'opening' | 'failed' | 'unavailable' | 'invalid' }
  | { kind: 'ready'; preview: BoardPreview };

function Preview({ preview }: { preview: BoardPreview }) {
  return (
    <span className="flex min-w-0 flex-col">
      {fill(t('linkMenu.open'), { title: preview.title })}
      {preview.mapped.map(({ name, label }) => (
        <span key={name} className="text-label text-muted">
          <bdi>{label}</bdi> · <bdi className="text-ink">{preview.values[name]?.join(' · ')}</bdi>
        </span>
      ))}
      {preview.defaults.map(({ label, values }, index) => (
        <span key={index} className="text-label text-muted">
          <bdi>{label}</bdi> · {t('linkMenu.default')} · <bdi>{values.length ? values.join(' · ') : t('linkMenu.all')}</bdi>
        </span>
      ))}
    </span>
  );
}

export function BoardLinkAction({ board, choose }: { board: BoardLinkState; choose: () => void }) {
  if (board.kind === 'ready') {
    return (
      <button role="menuitem" type="button" className={MENU_ROW_TALL} onClick={choose}>
        <Icon name="grid" />
        <Preview preview={board.preview} />
      </button>
    );
  }
  if (board.kind === 'loading') {
    return <div className="px-3 py-3"><Skeleton lines={2} /></div>;
  }
  if (board.kind === 'opening') {
    return <p role="status" className="px-3 py-3 text-control">{t('linkMenu.opening')}</p>;
  }
  return (
    <>
      <p role="alert" className="px-3 py-2 text-control">
        {t(`linkMenu.${board.kind}`)}
      </p>
      {board.kind === 'failed' && (
        <button role="menuitem" type="button" className={MENU_ROW} onClick={choose}>
          <Icon name="refresh" />
          {t('action.retry')}
        </button>
      )}
    </>
  );
}
