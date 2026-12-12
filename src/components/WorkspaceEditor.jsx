import React, { useEffect, useImperativeHandle, forwardRef, useCallback, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Placeholder from '@tiptap/extension-placeholder';
import { HighlightMark } from './HighlightMark';
import { collabExtensions } from '../collab/extensions';
import { COLLAB_FIELD, isRemoteTransaction } from '../collab/collab';
import { exportDocument } from '../collab/tabsExport';
import SyncBadge from '../collab/SyncBadge';
import { FeedbackHighlights } from '../feedback/FeedbackHighlights';
import FeedbackPanel from '../feedback/FeedbackPanel';
import { createAnchor, textIndex } from '../feedback/anchors';
import Toolbar from './Toolbar';
import './workspace-editor.css';

const SAVE_DEBOUNCE_MS = 600;
/** Full page height in px (US Letter at ~96dpi) */
const PAGE_HEIGHT = 1056;
/** Content area inside margins (1056 - 96*2) */
const PAGE_CONTENT_HEIGHT = 864;

const WorkspaceEditor = forwardRef(function WorkspaceEditor(
  {
    storageKey,
    initialHtml = '',
    readOnly = false,
    placeholder = 'Start typing your document…',
    flaggedContent = [],
    onChange,
    onPasteLarge,
    onTypingStart,
    onTypingStop,
    onPageChange,
    // Live editing (src/collab/useCollab): the Yjs document is the content, not initialHtml.
    collab = null,
    // Document tabs (src/collab/useDocumentTabs): the tab fragment on screen, and whether the
    // document has tabs (then saving and submitting cover every tab, with titles).
    tabField = COLLAB_FIELD,
    tabsEnabled = false,
    // Inline feedback on a submitted document (step 4.6):
    // { items, canComment, currentUid, onAdd(quote, comment), onDelete(id) }
    feedback = null,
  },
  ref
) {
  const saveTimer = useRef(null);
  const lastLenRef = useRef(0);
  const hasAppliedHighlights = useRef(false);
  const canvasRef = useRef(null);
  const [pageCount, setPageCount] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);

  const updatePages = useCallback(
    (editorInstance) => {
      const dom = editorInstance?.view?.dom;
      if (!dom) return;
      const contentH = dom.scrollHeight || PAGE_CONTENT_HEIGHT;
      const total = Math.max(1, Math.ceil(contentH / PAGE_HEIGHT));
      setPageCount(total);
      onPageChange?.(currentPage, total);
    },
    [currentPage, onPageChange]
  );

  const updateCurrentPageFromScroll = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const page = Math.max(1, Math.min(pageCount, Math.floor(canvas.scrollTop / PAGE_HEIGHT) + 1));
    setCurrentPage(page);
    onPageChange?.(page, pageCount);
  }, [pageCount, onPageChange]);

  const persist = useCallback(
    (html, text) => {
      if (!storageKey) return;
      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify({ html, text, savedAt: Date.now() })
        );
      } catch {
        /* quota */
      }
    },
    [storageKey]
  );

  // Set by the real paste handler so onUpdate can report the ACTUAL pasted text
  // (not a length-delta guess). Cleared after it's consumed.
  const pendingPasteRef = useRef(null);
  // True while this client loads the old Firestore text into a new live document.
  const seedingRef = useRef(false);

  // With tabs, "the document" is every tab with its title; otherwise the editor's content.
  const contentOf = (ed) =>
    collab && tabsEnabled ? exportDocument(collab.ydoc, ed.schema) : { html: ed.getHTML(), text: ed.getText() };

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, ...(collab ? { history: false } : {}) }),
      Underline,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Placeholder.configure({ placeholder }),
      HighlightMark,
      FeedbackHighlights,
      ...(collab ? collabExtensions(collab, tabField) : []),
    ],
    content: collab ? undefined : initialHtml || '<p></p>',
    editable: !readOnly && (!collab || collab.synced),
    editorProps: {
      // Capture the real clipboard text on paste — this is the accurate pasted
      // fragment, regardless of where in the document it was inserted.
      handlePaste: (_view, event) => {
        try {
          const pasted = event.clipboardData?.getData('text/plain') || '';
          if (pasted.trim()) pendingPasteRef.current = pasted;
        } catch {
          /* ignore */
        }
        return false; // let TipTap perform the actual paste
      },
    },
    onUpdate: ({ editor: ed, transaction }) => {
      const { html, text } = contentOf(ed);
      // Another member's change (or the one-time seed) arriving through Yjs: keep the view in
      // step, but don't count it as this student's edit, paste or writing time.
      if (collab && (seedingRef.current || isRemoteTransaction(transaction))) {
        lastLenRef.current = text.length;
        onChange?.({ html, text, remote: true });
        updatePages(ed);
        return;
      }
      const prevLen = lastLenRef.current;
      const delta = text.length - prevLen;
      // Prefer the real pasted text captured by handlePaste; fall back to delta.
      const pastedText = pendingPasteRef.current;
      pendingPasteRef.current = null;
      if (pastedText && onPasteLarge) {
        onPasteLarge({ html, text, delta, pastedText });
      } else if (delta >= 25 && onPasteLarge) {
        onPasteLarge({ html, text, delta });
      }
      lastLenRef.current = text.length;
      onChange?.({ html, text });
      onTypingStart?.();
      const dom = ed.view?.dom;
      if (dom) {
        const total = Math.max(1, Math.ceil((dom.scrollHeight || PAGE_CONTENT_HEIGHT) / PAGE_HEIGHT));
        setPageCount(total);
        onPageChange?.(currentPage, total);
      }
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        persist(html, text);
        onTypingStop?.();
      }, SAVE_DEBOUNCE_MS);
    },
  });

  useEffect(() => {
    if (!editor) return undefined;
    const dom = editor.view?.dom;
    if (dom) {
      const total = Math.max(1, Math.ceil((dom.scrollHeight || PAGE_CONTENT_HEIGHT) / PAGE_HEIGHT));
      setPageCount(total);
      onPageChange?.(1, total);
    }
    const onResize = () => updatePages(editor);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [editor, updatePages, onPageChange]);

  useEffect(() => {
    if (!editor || !storageKey || collab) return;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        const hasFirestoreContent = initialHtml && initialHtml.replace(/<[^>]+>/g, '').trim().length > 0;
        if (parsed.html && !hasFirestoreContent) {
          editor.commands.setContent(parsed.html, false);
          lastLenRef.current = (parsed.text || '').length;
          updatePages(editor);
        }
      }
    } catch {
      /* ignore */
    }
  }, [editor, storageKey, initialHtml, updatePages, collab]);

  useEffect(() => {
    // false: no 'update' event. It would count as typing and autosave the page as it is now,
    // which is still empty while the document's text is loading.
    if (editor) editor.setEditable(!readOnly && (!collab || collab.synced), false);
  }, [editor, readOnly, collab]);

  // First open of a file under live editing: the collab server asks one client to copy the
  // text saved by the old sync into the new Yjs document.
  useEffect(() => {
    if (!editor || !collab) return undefined;
    return collab.onSeed(async () => {
      const html = await collab.loadSeedHtml?.().catch(() => '');
      if (!html || !editor.isEmpty || editor.isDestroyed) return;
      seedingRef.current = true;
      try {
        editor.commands.setContent(html);
      } finally {
        seedingRef.current = false;
      }
    });
  }, [editor, collab]);

  useEffect(() => {
    if (!editor || !readOnly || !flaggedContent?.length) return;
    if (hasAppliedHighlights.current) return;

    flaggedContent.forEach((flag) => {
      if (flag.startIndex !== undefined && flag.endIndex !== undefined) {
        const from = Math.max(1, flag.startIndex);
        const to = Math.min(editor.state.doc.content.size - 1, flag.endIndex);
        if (to <= from) return;
        editor
          .chain()
          .setTextSelection({ from, to })
          .setMark('highlight', {
            type: flag.highlight === 'red' ? 'ai-generated' : 'plagiarism',
            reason: flag.reason || '',
            id: flag.id || '',
          })
          .run();
      }
    });

    hasAppliedHighlights.current = true;
  }, [editor, readOnly, flaggedContent]);

  // Load content ONCE per document (keyed by storageKey). Critically, we do NOT
  // re-apply `initialHtml` on every change — the parent echoes the editor's own
  // output back as `initialHtml`, and re-applying it (even while unfocused) can
  // overwrite freshly typed text with a stale value, i.e. "writing gets deleted".
  // A new file (new storageKey) loads its content; remote collaborator updates are
  // pushed imperatively via the `setContent` ref handle, guarded against active typing.
  const loadedKeyRef = useRef(null);
  useEffect(() => {
    if (!editor || collab) return;
    if (loadedKeyRef.current === storageKey) return; // already loaded this document
    loadedKeyRef.current = storageKey;
    if (initialHtml && editor.getHTML() !== initialHtml) {
      editor.commands.setContent(initialHtml, false);
      lastLenRef.current = editor.getText().length;
      hasAppliedHighlights.current = false;
      updatePages(editor);
    }
  }, [editor, storageKey, initialHtml, updatePages, collab]);

  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.commands.setFeedback(feedback?.items || []);
  }, [editor, feedback?.items]);

  // The lecturer's current selection as a quote anchor, or null.
  const getSelectionAnchor = useCallback(() => {
    if (!editor) return null;
    const { from, to } = editor.state.selection;
    const index = textIndex(editor.state.doc);
    const offsets = index.toOffsets(from, to);
    return offsets ? createAnchor(index.text, offsets.start, offsets.end) : null;
  }, [editor]);

  useImperativeHandle(ref, () => ({
    getHTML: () => (editor ? contentOf(editor).html : ''),
    getText: () => (editor ? contentOf(editor).text : ''),
    // Tab titles and word counts for the analysis report, or null without tabs.
    getTabs: () => (editor && collab && tabsEnabled ? exportDocument(collab.ydoc, editor.schema).tabs : null),
    getEditor: () => editor,
    getPageInfo: () => ({ current: currentPage, total: pageCount }),
    // Under live editing Yjs owns the content, so stale Firestore copies are never applied.
    setContent: (html) => {
      if (editor && html && !collab) {
        editor.commands.setContent(html, false);
        lastLenRef.current = editor.getText().length;
        updatePages(editor);
      }
    },
  }));

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
  }, []);

  const charCount = editor ? editor.getText().length : 0;

  return (
    <div className="workspace-editor-root">
      {!readOnly && <Toolbar editor={editor} disabled={readOnly} />}
      <div
        className="workspace-editor-canvas"
        ref={canvasRef}
        onScroll={updateCurrentPageFromScroll}
      >
        <div className="workspace-editor-gdoc-column">
          <div className={`workspace-editor-gdoc-page${readOnly ? ' read-only' : ''}`}>
            <EditorContent editor={editor} />
          </div>
        </div>
      </div>
      {readOnly && feedback && (
        <FeedbackPanel
          items={feedback.items}
          canComment={feedback.canComment}
          currentUid={feedback.currentUid}
          getSelectionAnchor={getSelectionAnchor}
          onAdd={feedback.onAdd}
          onDelete={feedback.onDelete}
        />
      )}
      <div className="workspace-editor-status">
        <span>{readOnly ? 'View only' : collab ? <SyncBadge collab={collab} /> : 'Auto-save enabled'}</span>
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

export default WorkspaceEditor;
