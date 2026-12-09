import { Fragment, type ReactNode } from 'react';

const PLACEHOLDER = /\{(\w+)\}/;

/**
 * `fill` for values that read left to right, such as an address or "+03:00": each is isolated, so a sign or a
 * dot does not move to the other end inside a right-to-left sentence.
 */
export function fillLtr(template: string, values: Record<string, string>): ReactNode {
  // The split keeps the names, which land at the odd places.
  return template.split(PLACEHOLDER).map((piece, index) => (
    <Fragment key={`${String(index)}-${piece}`}>
      {index % 2 === 0 ? (
        piece
      ) : (
        <bdi dir="ltr" className="whitespace-nowrap">
          {values[piece] ?? ''}
        </bdi>
      )}
    </Fragment>
  ));
}
