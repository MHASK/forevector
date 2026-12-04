import { isCanvasTextInput } from '@open-pencil/vue/canvas/text-edit'

import { saveDocument } from '@/app/cloud/integration'
import { saveWithFeedback } from '@/app/document/io/save/feedback'
import { getActiveEditorStore, type EditorStore } from '@/app/editor/active-store'
import { openGitFolder, saveToGitFolder } from '@/app/forevector/git/open'
import { openSaveVersion } from '@/app/forevector/git/version'
import { savePlacing } from '@/app/forevector/versions/app/placed'
import { noteSave } from '@/app/forevector/versions/app/saved'
import { openFileHistory } from '@/app/forevector/versions/history/state'
import { openSaveTo } from '@/app/storage/save-to/session'
import { getTabForStore, showsDocument } from '@/app/tabs'

/**
 * Commits the field being typed in, such as a layer name or a number, which commit on blur, so a
 * save writes what the field shows rather than its previous value. Text edited on the canvas is
 * written to the document as it is typed and keeps its focus.
 */
export function commitFocusedField(): void {
  if (typeof document === 'undefined') return
  const active = document.activeElement
  if (!(active instanceof HTMLElement) || isCanvasTextInput(active)) return
  const typing =
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    active.isContentEditable
  if (typing) active.blur()
}

/**
 * Runs a save only while a document is in front: Home and a New file tab have none. A field still
 * being typed in commits first, whether the save came from a menu or a key.
 */
function onDocument(run: (store: EditorStore) => void): () => void {
  return () => {
    if (!showsDocument()) return
    commitFocusedField()
    run(getActiveEditorStore())
  }
}

export function createSaveMenuActions() {
  return {
    save: onDocument((store) => {
      // Forevector: a draft saved to a file branches from its next edit (versions/app/placed.ts).
      void saveWithFeedback(() => savePlacing(store, () => saveDocument(store)), {
        key: store,
        isOpen: () => getTabForStore(store) !== undefined,
        hasUnsavedChanges: () => store.hasUnsavedChanges()
        // Forevector: a save on a branch says so in the file header (versions/app/saved.ts).
      }).then((saved) => saved && noteSave(store))
    }),
    'save-as': onDocument((store) => {
      // Forevector: the file saved to branches from its next edit (versions/app/placed.ts).
      void saveWithFeedback(() => savePlacing(store, () => store.saveFigFileAs()), {
        key: store,
        isOpen: () => getTabForStore(store) !== undefined,
        hasUnsavedChanges: () => store.hasUnsavedChanges()
      })
    }),
    'save-to': onDocument((store) => void openSaveTo(store)),
    // Forevector: a git folder, and a version that is a commit there (forevector/git).
    'save-to-git': onDocument((store) => void saveToGitFolder(store)),
    'open-git': () => void openGitFolder(),
    'save-version': onDocument((store) => openSaveVersion(store)),
    // Forevector: every file's version history, local and shared alike (versions/history).
    'version-history': onDocument((store) => openFileHistory(store))
  }
}
