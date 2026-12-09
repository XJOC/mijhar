import { parseRichText, type Block, type Inline } from '../../dashboards/textFormat';
import { div, el, span, txt, type Html } from './html';
import type { PdfColors } from './palette';

function inline(nodes: readonly Inline[], colors: PdfColors): Html[] {
  return nodes.map((node) => {
    switch (node.type) {
      case 'text':
        return txt(node.text);
      case 'strong':
        return span('font-weight:600', inline(node.children, colors));
      case 'em':
        return span('font-style:italic', inline(node.children, colors));
      case 'link':
        // A PDF page is read on paper too: the address is written out beside the label.
        return span('', [txt(node.label), span(`color:${colors.muted}`, txt(` (${node.href})`))]);
      case 'break':
        return txt(' ');
    }
  });
}

function block(item: Block, colors: PdfColors): Html {
  switch (item.type) {
    case 'paragraph':
      return div('display:block;margin-bottom:6px', inline(item.children, colors));
    case 'heading':
      return div(`display:block;margin-bottom:4px;font-size:${item.level === 3 ? '14' : '13'}px;font-weight:600`, inline(item.children, colors));
    case 'list':
      return div(
        'display:flex;flex-direction:column;gap:2px;margin-bottom:6px',
        item.items.map((entry, index) =>
          div('display:flex;gap:6px', [span(`color:${colors.muted}`, txt(item.ordered ? `${String(index + 1)}.` : '•')), div('display:block;flex:1', inline(entry, colors))]),
        ),
      );
  }
}

/** A text card's body: its paragraphs, headings and lists in the marks the editor allows. */
export function textBody(source: string, colors: PdfColors): Html {
  return el('div', `display:block;font-size:13px;line-height:1.6;color:${colors.ink2}`, parseRichText(source).map((item) => block(item, colors)));
}
