import { createContext, useRef, type ReactNode } from 'react';

import { language, t } from '../i18n';
import { columnSize } from './tableColumns';

export type ResizeColumn = (name: string, width: number | undefined) => void;

export const TableEditing = createContext<{
  resize: ResizeColumn;
  header: (name: string, numeric: boolean) => ReactNode;
  cell?: ((name: string, raw: string, content: ReactNode) => ReactNode) | undefined;
  original: boolean;
} | null>(null);

export function ColumnResize({ name, width, change }: { name: string; width: number; change: ResizeColumn }) {
  const start = useRef<{ x: number; width: number } | null>(null);
  const direction = language.dir === 'rtl' ? -1 : 1;
  return (
    <span
      role="separator"
      tabIndex={0}
      aria-label={t('builder.column_width') + ' ' + name}
      aria-orientation="vertical"
      aria-valuemin={64}
      aria-valuemax={420}
      aria-valuenow={width}
      className="absolute inset-y-0 end-0 flex w-3 cursor-col-resize touch-none items-center justify-center before:h-4 before:w-0.5 before:bg-seam-strong hover:before:bg-accent focus-visible:before:bg-accent pointer-fine:not-focus-visible:not-in-[tr:hover]:before:opacity-0"
      onPointerDown={(event) => {
        event.preventDefault();
        start.current = { x: event.clientX, width: event.currentTarget.parentElement?.offsetWidth ?? width };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const drag = start.current;
        if (drag && event.currentTarget.hasPointerCapture(event.pointerId)) change(name, columnSize(drag.width + direction * (event.clientX - drag.x)));
      }}
      onLostPointerCapture={() => { start.current = null; }}
      onDoubleClick={() => change(name, undefined)}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const current = event.currentTarget.parentElement?.offsetWidth ?? width;
        change(name, columnSize(current + (event.key === 'ArrowLeft' ? -8 : 8) * direction));
      }}
    />
  );
}
