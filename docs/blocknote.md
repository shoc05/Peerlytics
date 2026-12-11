# BlockNote editor for live documents

Students can write live (co-edited) documents in [BlockNote](https://www.blocknotejs.org/) instead of the TipTap editor. Nothing else on the student side changes, and lecturer screens are not affected.

## When BlockNote is used

`WorkspacePanel.jsx` shows `src/components/BlockNoteWorkspaceEditor.jsx` only when **all** of these are true:

- the `blocknote_enabled` flag is on;
- the `yjs_enabled` flag is on (`blocknote_enabled` is forced off without it);
- the open file is a document with live editing (the collab server is reachable);
- the student can edit it: it is not read-only, locked by the deadline or submitted.

Everything else stays on `WorkspaceEditor` (TipTap): read-only views, submitted documents, lecturer views, inline feedback, and every document without live editing. BlockNote and Mantine are loaded only when they are needed, as a separate chunk, so the app's main download does not grow.

## What stays the same

- **Layout.** The same toolbar bar (BlockNote's formatting toolbar sits in it), page card and status bar with the sync badge, page count and character count. Light and dark follow the app's dark mode toggle.
- **Tracking.** The same callbacks as `WorkspaceEditor`: pastes (with the real clipboard text) go to the paste classifier, typing start and stop drive writing time and edit counts, and changes from other members (`yjs-remote`) are never counted as this student's work. Only time, counts, paste events and versions are recorded, never keystrokes.
- **Saving and submitting.** `getHTML`, `getText` and `getTabs` return the document as HTML and plain text, with every tab and its title when document tabs are on, so saving, versions, analysis and submission work as before.

## How the Yjs document is shared

BlockNote has its own fragment for each tab, `bn:default` and `bn:tab:<id>` (`src/collab/blocknote.js`). It never edits the TipTap fragments (`default`, `tab:<id>`), because the two editors use different schemas.

- **New document:** the collab server asks one client to copy the text saved by the old Firestore sync, as it does for TipTap.
- **Document already written in TipTap:** the first time it opens in BlockNote, the TipTap text is copied once into the empty BlockNote fragment.
- **Turning the flag off again:** documents open in TipTap with the text they had before BlockNote. Edits made in BlockNote are in the saved HTML and versions, but not in the TipTap fragment. Treat switching back as a rollback, not something to do back and forth.

The editor is created only after the document has arrived from the collab server. BlockNote writes an empty page as soon as it starts, which would otherwise end up next to the real text.

If two students open a TipTap document for the first time in BlockNote at the same moment, both may copy the old text. Turn the flag on at a quiet time (no open documents) to avoid this.

## Turn it on

**Production / staging:** in the Firebase console, Run → Remote Config, set `yjs_enabled` and `blocknote_enabled` to `true`, then **Publish changes**. Open documents switch the next time they are opened. To turn it off, set `blocknote_enabled` back to `false`.

**Locally** (overrides Remote Config in development only, see `envOverrides` in `src/flags/flags.js`): add to `.env`, then restart `npm run dev`:

```bash
VITE_FLAG_YJS_ENABLED=true
VITE_FLAG_BLOCKNOTE_ENABLED=true
VITE_COLLAB_URL=ws://localhost:1234   # and run the collab server: docker compose up -d collab
```

The defaults stay `false` in code (`src/flags/flags.js`, `backend/src/flags/index.js`, `remoteconfig.template.json`); `src/flags/flags.test.js` checks that.

## Tests

- `src/collab/blocknote.test.js`: the separate fragment names, plain text from blocks, and the tab export reading BlockNote fragments.
- `src/flags/flags.test.js`: `blocknote_enabled` is off by default and off without `yjs_enabled`.
- `e2e/visual/blocknote.spec.js`: two students write in one document, and it is still there after several reloads. Run `cd collab && npm ci` once, then `VISUAL_BLOCKNOTE=true npm run test:visual`.
- `e2e/visual/document-open.spec.js`: opening and closing a document without typing changes nothing, in either editor.
