// BlockNote on live documents (docs/blocknote.md). BlockNote keeps its own Yjs fragment per
// document tab ("bn:default", "bn:tab:<id>"), never the TipTap one: the two editors use
// different schemas, so sharing a fragment would corrupt it. Pure, for node --test.
import { listTabs, fragmentName } from './tabs.js';

export const BN_PREFIX = 'bn:';

/** The BlockNote fragment name for a TipTap fragment name ("default" -> "bn:default"). */
export const blockNoteField = (field) => `${BN_PREFIX}${field}`;

/** Plain text of BlockNote blocks, one block per paragraph, like editor.getText() in TipTap. */
export function blocksToText(blocks = []) {
  const parts = [];
  const walk = (list) => {
    for (const block of list || []) {
      const content = block.content;
      if (Array.isArray(content)) {
        parts.push(content.map(inlineText).join(''));
      } else if (content?.type === 'tableContent') {
        for (const row of content.rows || []) {
          parts.push(row.cells.map((cell) => (Array.isArray(cell) ? cell : cell?.content || []).map(inlineText).join('')).join('\t'));
        }
      }
      walk(block.children);
    }
  };
  walk(blocks);
  return parts.join('\n\n');
}

function inlineText(node) {
  if (!node) return '';
  if (node.type === 'text') return node.text || '';
  if (node.type === 'link') return (node.content || []).map(inlineText).join('');
  return '';
}

/** True when a Yjs XML fragment holds no content. */
export const fragmentIsEmpty = (fragment) => !fragment || fragment.length === 0;

/**
 * The whole document, every tab with its title ({ html, text, tabs }) using `exportTabs`,
 * reading each tab's BlockNote fragment. `serialize(fragment)` returns { html, text }.
 */
export function blockNoteTabSerializer(ydoc, serialize) {
  const byTipTapFragment = new Map(
    listTabs(ydoc).map((tab) => [ydoc.getXmlFragment(fragmentName(tab.id)), ydoc.getXmlFragment(blockNoteField(fragmentName(tab.id)))])
  );
  return (tiptapFragment) => serialize(byTipTapFragment.get(tiptapFragment) || tiptapFragment);
}
