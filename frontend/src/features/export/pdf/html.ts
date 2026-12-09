// The PDF is laid out from HTML text that takumi-pdf reads. Every piece is an
// `Html` value: text goes through `txt` (escaped), tags through `el`, so a card
// title such as "a < b" can never become markup.

declare const markup: unique symbol;

/** Markup that is safe to join into the document: built by `el`, `txt` or `raw`. */
export type Html = string & { readonly [markup]: true };

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Text as markup. */
export function txt(text: string): Html {
  return text.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char) as Html;
}

/** Markup written in this module's own code, never from data. */
export function raw(markupText: string): Html {
  return markupText as Html;
}

export type Children = Html | readonly (Html | null | false)[];

function join(children: Children): string {
  return typeof children === 'string' ? children : children.filter((child) => child !== null && child !== false).join('');
}

/** A tag with an inline style; the style is code, so it holds no data. */
export function el(tag: string, style: string, children: Children = raw('')): Html {
  return `<${tag} style="${style}">${join(children)}</${tag}>` as Html;
}

export function div(style: string, children: Children = raw('')): Html {
  return el('div', style, children);
}

export function span(style: string, children: Children = raw('')): Html {
  return el('span', style, children);
}

/** An image from a data URL, drawn at the given pixel size. */
export function img(src: string, width: number, height: number, style = ''): Html {
  return `<img src="${txt(src)}" style="width:${String(width)}px;height:${String(height)}px;${style}"/>` as Html;
}

/**
 * A run kept in reading order inside right-to-left text. takumi's bidi writes
 * "2026-12-06" as "06-12-2026" in an Arabic line unless it is isolated.
 */
export function isolate(children: Children, extra = ''): Html {
  return span(`unicode-bidi:isolate;direction:ltr;${extra}`, children);
}

// Any letter of the Arabic blocks: text with none reads left to right ("2026-12-06", "A-17"), however the line around it runs.
const ARABIC = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

/** Text for a cell or a label: kept in reading order when it holds no Arabic, so a date or a code is never turned around. */
export function smart(text: string, extra = ''): Html {
  return ARABIC.test(text) ? txt(text) : isolate(txt(text), extra);
}

/**
 * A message with `{name}` holes: the message's own words are escaped, each
 * hole takes markup the caller built.
 */
export function fill(template: string, holes: Record<string, Html>): Html {
  const parts = template.split(/(\{[a-z_]+\})/);
  return parts
    .map((part) => (/^\{[a-z_]+\}$/.test(part) ? (holes[part.slice(1, -1)] ?? txt(part)) : txt(part)))
    .join('') as Html;
}
