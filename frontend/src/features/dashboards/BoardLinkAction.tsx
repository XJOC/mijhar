import { Icon } from '../../components/icons';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import type { BoardPreview } from './boardJump';
import { fill } from './drill';

export type BoardLinkState =
  | { kind: 'loading' | 'opening' | 'failed' | 'unavailable' | 'invalid' }
  | { kind: 'ready'; preview: BoardPreview };

const ACTION = 'flex w-full min-h-14 items-center gap-2.5 rounded-sm px-3 py-2 text-start text-body wrap-anywhere hover:bg-panel focus-visible:bg-panel';

function Preview({ preview }: { preview: BoardPreview }) {
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="font-semibold text-ink">{fill(t('linkMenu.open'), { title: preview.title })}</span>
      {preview.mapped.map(({ name, label }) => (
        <span key={name} className="text-control">
          <bdi>{label}</bdi> · <bdi className="font-medium text-ink">{preview.values[name]?.join(' · ')}</bdi>
        </span>
      ))}
      {preview.defaults.map(({ label, values }, index) => (
        <span key={index} className="text-control text-muted">
          <bdi>{label}</bdi> · {t('linkMenu.default')} · <bdi>{values.length ? values.join(' · ') : t('linkMenu.all')}</bdi>
        </span>
      ))}
    </span>
  );
}

export function BoardLinkAction({ board, choose }: { board: BoardLinkState; choose: () => void }) {
  if (board.kind === 'ready') {
    return (
      <button role="menuitem" type="button" className={ACTION} onClick={choose}>
        <Icon name="grid" size={16} className="text-accent-text" />
        <Preview preview={board.preview} />
      </button>
    );
  }
  if (board.kind === 'loading') {
    return <div className="px-3 py-3"><Skeleton lines={2} /></div>;
  }
  if (board.kind === 'opening') {
    return <p role="status" className="px-3 py-3 text-body">{t('linkMenu.opening')}</p>;
  }
  return (
    <>
      <p role="alert" className="px-3 py-2 text-body text-ink">
        {t(`linkMenu.${board.kind}`)}
      </p>
      {board.kind === 'failed' && (
        <button role="menuitem" type="button" className={ACTION} onClick={choose}>
          <Icon name="refresh" size={16} className="text-accent-text" />
          {t('action.retry')}
        </button>
      )}
    </>
  );
}
