// BlockNote as the editor for live student documents (docs/blocknote.md). Used only when the
// blocknote_enabled and yjs_enabled flags are on and the document is live and editable;
// read-only and submitted views stay on WorkspaceEditor. It keeps WorkspaceEditor's layout
// (toolbar area, page card, status bar) and its props and ref API, so WorkspacePanel's
// tracking (pastes, typing time, edits, versions) works the same.
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { getSchema } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import { CollaborationExtension, yXmlFragmentToBlocks } from '@blocknote/core/yjs';
import { BlockNoteViewEditor, FormattingToolbar, useCreateBlockNote } from '@blocknote/react';
import { BlockNoteView } from '@blocknote/mantine';
import '@blocknote/mantine/style.css';
import { COLLAB_FIELD } from '../collab/collab';
import { exportTabs } from '../collab/tabs';
import { fragmentSerializer } from '../collab/tabsExport';
import { blockNoteField, blockNoteTabSerializer, blocksToText, fragmentIsEmpty } from '../collab/blocknote';
import SyncBadge from '../collab/SyncBadge';
import { HighlightMark } from './HighlightMark';
import './workspace-editor.css';
import './blocknote-workspace.css';

const SAVE_DEBOUNCE_MS = 600;
const PAGE_HEIGHT = 1056;
const PAGE_CONTENT_HEIGHT = 864;

// The TipTap schema, to read a document's old TipTap fragment once when it moves to BlockNote.
let tiptapSchema = null;
const getTipTapSchema = () =>
  (tiptapSchema ||= getSchema([StarterKit, Underline, TextAlign.configure({ types: ['heading', 'paragraph'] }), HighlightMark]));

const LiveBlockNoteEditor = forwardRef(function LiveBlockNoteEditor(
  {
    storageKey,
    placeholder = 'Start typing your document…',
    onChange,
    onPasteLarge,
    onTypingStart,
    onTypingStop,
    onPageChange,
    collab,
    tabField = COLLAB_FIELD,
    tabsEnabled = false,
    darkMode = false,
  },
  ref
) {
  const saveTimer = useRef(null);
  const lastLenRef = useRef(0);
  const pendingPasteRef = useRef(null);
  const seedingRef = useRef(false);
  const canvasRef = useRef(null);
  const [pageCount, setPageCount] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [charCount, setCharCount] = useState(0);

  const editor = useCreateBlockNote(
    {
      placeholders: { default: placeholder, emptyDocument: placeholder },
      extensions: [
        CollaborationExtension({
          fragment: collab.ydoc.getXmlFragment(blockNoteField(tabField)),
          user: collab.user,
          provider: collab.provider,
        }),
      ],
      // Note the real clipboard text, then let BlockNote paste as usual.
      pasteHandler: ({ event, defaultPasteHandler }) => {
        try {
          const pasted = event.clipboardData?.getData('text/plain') || '';
          if (pasted.trim()) pendingPasteRef.current = pasted;
        } catch {
          /* ignore */
        }
        return defaultPasteHandler();
      },
    },
    [collab.ydoc, tabField]
  );

  // { html, text } of one BlockNote fragment.
  const serialize = useCallback(
    (fragment) => {
      const blocks = yXmlFragmentToBlocks(editor, fragment);
      return { html: editor.blocksToHTMLLossy(blocks), text: blocksToText(blocks) };
    },
    [editor]
  );

  // With tabs, "the document" is every tab with its title; otherwise this editor's content.
  const contentOf = useCallback(() => {
    if (tabsEnabled) return exportTabs(collab.ydoc, blockNoteTabSerializer(collab.ydoc, serialize));
    const blocks = editor.document;
    return { html: editor.blocksToHTMLLossy(blocks), text: blocksToText(blocks) };
  }, [tabsEnabled, collab.ydoc, serialize, editor]);

  const measurePages = useCallback(() => {
    const dom = canvasRef.current?.querySelector('.bn-editor');
    const total = Math.max(1, Math.ceil((dom?.scrollHeight || PAGE_CONTENT_HEIGHT) / PAGE_HEIGHT));
    setPageCount(total);
    return total;
  }, []);

  const persist = useCallback(
    (html, text) => {
      if (!storageKey) return;
      try {
        localStorage.setItem(storageKey, JSON.stringify({ html, text, savedAt: Date.now() }));
      } catch {
        /* quota */
      }
    },
    [storageKey]
  );

  useEffect(() => {
    return editor.onChange((_ed, { getChanges }) => {
      const { html, text } = contentOf();
      setCharCount(text.length);
      const changes = getChanges();
      const remote = seedingRef.current || (changes.length > 0 && changes.every((c) => c.source?.type === 'yjs-remote'));
      // Another member's change (or the one-time seed) through Yjs: keep the view in step, but
      // don't count it as this student's edit, paste or writing time.
      if (remote) {
        lastLenRef.current = text.length;
        onChange?.({ html, text, remote: true });
        measurePages();
        return;
      }
      const delta = text.length - lastLenRef.current;
      const pastedText = pendingPasteRef.current;
      pendingPasteRef.current = null;
      if (pastedText && onPasteLarge) onPasteLarge({ html, text, delta, pastedText });
      else if (delta >= 25 && onPasteLarge) onPasteLarge({ html, text, delta });
      lastLenRef.current = text.length;
      onChange?.({ html, text });
      onTypingStart?.();
      onPageChange?.(currentPage, measurePages());
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        persist(html, text);
        onTypingStop?.();
      }, SAVE_DEBOUNCE_MS);
    });
  }, [editor, contentOf, onChange, onPasteLarge, onTypingStart, onTypingStop, onPageChange, currentPage, measurePages, persist]);

  // Load content into an empty BlockNote fragment, marked as not this student's typing.
  const loadHtml = useCallback(
    async (html) => {
      if (!html || !editor.isEmpty) return;
      const blocks = await editor.tryParseHTMLToBlocks(html);
      if (!blocks.length || !editor.isEmpty) return;
      seedingRef.current = true;
      try {
        editor.replaceBlocks(editor.document, blocks);
      } finally {
        seedingRef.current = false;
      }
    },
    [editor]
  );

  // Once synced: a document that was written in the TipTap editor moves its text across once.
  useEffect(() => {
    if (!collab.synced) return;
    const own = collab.ydoc.getXmlFragment(blockNoteField(tabField));
    const old = collab.ydoc.getXmlFragment(tabField);
    if (fragmentIsEmpty(own) && !fragmentIsEmpty(old)) {
      try {
        loadHtml(fragmentSerializer(getTipTapSchema())(old).html);
      } catch (err) {
        console.warn('[BlockNote] could not read the TipTap copy of this document:', err.message);
      }
    }
    const { text } = contentOf();
    lastLenRef.current = text.length;
    setCharCount(text.length);
    onPageChange?.(1, measurePages());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collab.synced, collab.ydoc, tabField]);

  // First open of a file under live editing: the collab server asks one client to copy the text
  // saved by the old sync into the new Yjs document.
  useEffect(
    () =>
      collab.onSeed(async () => {
        const html = await collab.loadSeedHtml?.().catch(() => '');
        await loadHtml(html);
      }),
    [collab, loadHtml]
  );

  useEffect(() => {
    const onResize = () => measurePages();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [measurePages]);

  useEffect(() => () => saveTimer.current && clearTimeout(saveTimer.current), []);

  const onScroll = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const page = Math.max(1, Math.min(pageCount, Math.floor(canvas.scrollTop / PAGE_HEIGHT) + 1));
    setCurrentPage(page);
    onPageChange?.(page, pageCount);
  };

  useImperativeHandle(ref, () => ({
    getHTML: () => contentOf().html,
    getText: () => contentOf().text,
    getTabs: () => (tabsEnabled ? contentOf().tabs : null),
    getEditor: () => editor,
    getPageInfo: () => ({ current: currentPage, total: pageCount }),
    // Yjs owns the content under live editing, so stale Firestore copies are never applied.
    setContent: () => {},
  }));

  return (
    <div className="workspace-editor-root bn-workspace" data-theme={darkMode ? 'dark' : 'light'}>
      <BlockNoteView
        editor={editor}
        theme={darkMode ? 'dark' : 'light'}
        editable={Boolean(collab.synced)}
        formattingToolbar={false}
        renderEditor={false}
        className="bn-workspace-view"
      >
        <div className="workspace-editor-toolbar bn-workspace-toolbar" aria-label="Formatting">
          <FormattingToolbar />
        </div>
        <div className="workspace-editor-canvas" ref={canvasRef} onScroll={onScroll}>
          <div className="workspace-editor-gdoc-column">
            <div className="workspace-editor-gdoc-page bn-workspace-page">
              <BlockNoteViewEditor />
            </div>
          </div>
        </div>
      </BlockNoteView>
      <div className="workspace-editor-status">
        <span><SyncBadge collab={collab} /></span>
        <span>
          Page {currentPage}
          {pageCount > 1 ? ` of ${pageCount}` : ''}
          {' · '}
          {charCount} characters
        </span>
      </div>
    </div>
  );
});

// The editor is created only once the document has arrived. BlockNote writes an empty page into
// the Yjs document as soon as it starts, so starting earlier would put that page next to the
// real text, and BlockNote shows only one of the two.
const BlockNoteWorkspaceEditor = forwardRef(function BlockNoteWorkspaceEditor(props, ref) {
  const { collab, darkMode = false } = props;
  if (collab.synced) return <LiveBlockNoteEditor {...props} ref={ref} />;
  return (
    <div className="workspace-editor-root bn-workspace" data-theme={darkMode ? 'dark' : 'light'} aria-busy="true">
      <div className="workspace-editor-canvas">
        <div className="workspace-editor-gdoc-column">
          <div className="workspace-editor-gdoc-page bn-workspace-page" />
        </div>
      </div>
      <div className="workspace-editor-status">
        <span><SyncBadge collab={collab} /></span>
      </div>
    </div>
  );
});

export default BlockNoteWorkspaceEditor;
