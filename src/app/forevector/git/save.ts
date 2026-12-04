/**
 * Forevector: saving a file kept in a git folder. Instead of a `.fig`, the document is written as
 * its `<Name>.tomadora` folder of readable files, rewriting only the files that changed. A save
 * never commits by itself: commits come at the moments `commits.ts` names. While the folder
 * changed on disk unseen (`outside.ts`), autosave leaves it alone; a save the person asks for
 * writes over it.
 *
 * The document's save actions call `save` first (`document/io/source/actions.ts`); it answers
 * null for any file not in a git folder, which then saves as it always did.
 */
import type { SceneGraph } from '@open-pencil/scene-graph'
import { createMutex } from '@open-pencil/std/async'

import type { StorageDocumentBinding } from '@/app/integrations/storage/types'

import { gitFolderOf, isGitBinding } from './binding'
import { writeGitDocument } from './folder'
import { gitSessionForDir } from './registry'

export interface GitFolderSaveOptions {
  readonly graph: () => SceneGraph
  readonly getStorageBinding: () => StorageDocumentBinding | null
  readonly setSavedVersion: (version: number) => void
  readonly setLastWriteTime: (time: number) => void
  readonly onWriteSuccess?: (version: number) => void | Promise<void>
}

export interface GitFolderSave {
  /**
   * Writes the document's folder as of `version`; null when the file is not in a git folder.
   * `asked` is a save the person asked for, which writes over a change made on disk.
   */
  save(version: number, asked: boolean): Promise<boolean> | null
}

export function createGitFolderSave(options: GitFolderSaveOptions): GitFolderSave {
  /** One write at a time, so two never write the folder at once. */
  const writes = createMutex()

  return {
    save(version, asked) {
      const binding = options.getStorageBinding()
      if (!isGitBinding(binding)) return null
      const dir = gitFolderOf(binding)
      return writes.run(async () => {
        const session = gitSessionForDir(dir)
        if (!asked && session?.outside.pending.value) return false
        const done = session?.beginSave()
        try {
          const result = await writeGitDocument(dir, options.graph())
          options.setLastWriteTime(Date.now())
          options.setSavedVersion(version)
          try {
            await options.onWriteSuccess?.(version)
          } catch (error) {
            console.warn('[Git] Cleanup after saving the folder failed', error)
          }
          session?.afterSave(result)
          return true
        } finally {
          done?.()
        }
      })
    }
  }
}
