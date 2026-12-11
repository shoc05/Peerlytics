import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { blockNoteField, blockNoteTabSerializer, blocksToText, fragmentIsEmpty } from './blocknote.js';
import { addTab, ensureTabs, exportTabs, fragmentName } from './tabs.js';

test('BlockNote gets its own fragment, never the TipTap one', () => {
  assert.equal(blockNoteField('default'), 'bn:default');
  assert.equal(blockNoteField('tab:abc'), 'bn:tab:abc');
  assert.notEqual(blockNoteField('default'), 'default');
});

test('blocksToText: one paragraph per block, links and nested blocks included', () => {
  const blocks = [
    { type: 'heading', content: [{ type: 'text', text: 'Intro' }], children: [] },
    {
      type: 'paragraph',
      content: [{ type: 'text', text: 'See ' }, { type: 'link', content: [{ type: 'text', text: 'this' }] }],
      children: [{ type: 'paragraph', content: [{ type: 'text', text: 'Nested' }], children: [] }],
    },
    { type: 'image', content: undefined, children: [] },
    { type: 'table', content: { type: 'tableContent', rows: [{ cells: [[{ type: 'text', text: 'a' }], [{ type: 'text', text: 'b' }]] }] }, children: [] },
  ];
  assert.equal(blocksToText(blocks), 'Intro\n\nSee this\n\nNested\n\na\tb');
  assert.equal(blocksToText([]), '');
});

test('fragmentIsEmpty', () => {
  const doc = new Y.Doc();
  const f = doc.getXmlFragment('bn:default');
  assert.equal(fragmentIsEmpty(f), true);
  f.insert(0, [new Y.XmlElement('blockGroup')]);
  assert.equal(fragmentIsEmpty(f), false);
});

test('the tab export reads each tab from its BlockNote fragment', () => {
  const doc = new Y.Doc();
  ensureTabs(doc);
  const second = addTab(doc, { title: 'Method' });
  const seen = [];
  const serialize = blockNoteTabSerializer(doc, (fragment) => {
    seen.push(fragment);
    return { html: '<p>x</p>', text: 'x' };
  });
  const out = exportTabs(doc, serialize);
  assert.equal(out.tabs.length, 2);
  assert.deepEqual(seen, [doc.getXmlFragment('bn:default'), doc.getXmlFragment(`bn:${fragmentName(second)}`)]);
});
