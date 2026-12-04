/**
 * Forevector: opening a file kept in a git folder. A stored document of the `git-folder` provider
 * reads its folder from disk instead of a `.fig` (`tabs/open/storage.ts` asks `readGitDocumentToShow`
 * and shows what it read); Home's recent files, a branch's main and a reload all open it that way.
 * A folder written by a newer Tomadora opens read only.
 *
 * Reachable from the tab and document modules, so it imports none of them: no cycle at boot.
 */
import type { SceneGraph } from '@open-pencil/scene-graph'
import { messageStores } from '@open-pencil/vue/i18n'

import type { EditorPreparationHandle } from '@/app/editor/preparation/types'
import type { EditorStore } from '@/app/editor/session'
import type { StorageDocument, StorageDocumentBinding } from '@/app/integrations/storage/types'
import { toast } from '@/app/shell/ui'

import { gitBinding, gitFileName, gitFolderOf } from './binding'
import { readGitDocument } from './folder'
import { gitOpen } from './native'

export interface GitDocumentToShow {
  readonly graph: SceneGraph
  /** The binding the tab keeps, with the repository found again when it came without one. */
  readonly binding: StorageDocumentBinding
  readonly name: string
  /** Once the tab shows it: a folder from a newer Tomadora is read only. */
  shown(store: EditorStore): void
}

/** Reads the file kept in the git folder `binding` names, for a tab to show. */
export async function readGitDocumentToShow(
  binding: StorageDocumentBinding,
  document: StorageDocument,
  load: EditorPreparationHandle
): Promise<GitDocumentToShow> {
  const dir = gitFolderOf(binding)
  load.update({ phase: 'reading', detail: document.name })
  const read = await readGitDocument(dir)
  load.signal.throwIfAborted()
  const bound = binding.containerId ? binding : gitBinding(dir, (await gitOpen(dir))?.root ?? dir)
  return {
    graph: read.graph,
    binding: bound,
    name: document.name || gitFileName(dir),
    shown(store) {
      if (!read.readOnly) return
      store.setReadOnly(true)
      toast.warning(messageStores['work/git'].get().newerFormat)
    }
  }
}
