import type { ReactNode } from 'react';

import { parseRichText, type Block, type Inline } from './textFormat';

function inlineNodes(nodes: readonly Inline[]): ReactNode[] {
  return nodes.map((node, index) => {
    switch (node.type) {
      case 'text':
        return node.text;
      case 'break':
        return <br key={index} />;
      case 'strong':
        return (
          <strong key={index} className="font-semibold text-ink">
            {inlineNodes(node.children)}
          </strong>
        );
      case 'em':
        return <em key={index}>{inlineNodes(node.children)}</em>;
      case 'link':
        return (
          <a
            key={index}
            href={node.href}
            // A web page opens beside the dashboard; a mail link hands over to the mail app.
            {...(node.href.toLowerCase().startsWith('mailto:') ? {} : { target: '_blank' })}
            rel="noopener noreferrer"
            className="text-accent-text underline underline-offset-3"
          >
            {node.label}
          </a>
        );
    }
  });
}

const LIST = 'ps-[1.3em] marker:text-muted';

function blockNode(block: Block, index: number): ReactNode {
  switch (block.type) {
    case 'paragraph':
      return (
        <p key={index} className="mt-2 first:mt-0">
          {inlineNodes(block.children)}
        </p>
      );
    case 'heading':
      return block.level === 3 ? (
        <h3 key={index} className="mt-3.5 text-title leading-[1.45] font-semibold text-ink first:mt-0">
          {inlineNodes(block.children)}
        </h3>
      ) : (
        <h4 key={index} className="mt-3.5 text-control leading-normal font-semibold text-ink first:mt-0">
          {inlineNodes(block.children)}
        </h4>
      );
    case 'list': {
      const items = block.items.map((item, itemIndex) => (
        <li key={itemIndex} className="mt-0.5 first:mt-0">
          {inlineNodes(item)}
        </li>
      ));
      return block.ordered ? (
        <ol key={index} className={`mt-2 list-decimal first:mt-0 ${LIST} marker:font-figure marker:text-label`}>
          {items}
        </ol>
      ) : (
        <ul key={index} className={`mt-2 list-disc first:mt-0 ${LIST}`}>
          {items}
        </ul>
      );
    }
  }
}

/**
 * A text card's body in the allowed marks (docs/design/tabs.md). It draws
 * React elements only, so a tag typed in the text shows as text.
 */
export function RichText({ source }: { source: string }) {
  return <div className="max-w-[68ch] text-body leading-[1.7] text-ink-2 text-pretty">{parseRichText(source).map(blockNode)}</div>;
}
