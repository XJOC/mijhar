import { t } from '../../../i18n';
import { HEIGHT_LABEL } from '../../editor/layoutInput';
import { Segmented } from '../../editor/Segmented';
import { HEIGHTS } from '../../editor/widgetList';
import { WidthPicker } from '../../editor/WidthPicker';
import type { Box, Patch } from './placement';

/** Width and height as the card editor has them; both write the same values. */
export function SizeControls({ box, onSize }: { box: Box; onSize: (patch: Patch) => void }) {
  if (box.heading) {
    return <p className="text-label text-muted">{t('arrange.heading_note')}</p>;
  }
  return (
    <>
      <WidthPicker value={box.width} onChange={(width) => onSize({ width })} />
      <Segmented
        label={t('widgets.height')}
        value={box.height}
        options={HEIGHTS}
        optionLabel={(height) => t(HEIGHT_LABEL[height] ?? 'widgets.height_medium')}
        onChange={(height) => onSize({ height })}
      />
    </>
  );
}
