/**
 * Forevector: putting a file in a git folder, and opening one from there.
 *
 * - "Save to a Git Folder…" (File menu, and Save to's "Git folder…"): the person picks a folder in
 *   a repository; the file is written there as `<Name>.tomadora` and committed once ("Add
 *   <Name>"). A folder in no repository asks first, then starts one (`gitInitChoice`). The tab
 *   moves to the saved file, as Save to moves it; the file it came from is left as it was.
 * - "Open a Git Folder…": the person picks a `<Name>.tomadora` folder in a repository, such as one
 *   a teammate pushed or an agent wrote, and it opens as the stored document it is.
 */
import { open } from '@tauri-apps/plugin-dialog'
import { stat } from '@tauri-apps/plugin-fs'
import { shallowRef } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'
import { messageStores } from '@open-pencil/vue/i18n'

import type { EditorStore } from '@/app/editor/session'
import { toast } from '@/app/shell/ui'
import { writeDocumentTo } from '@/app/storage/save-to/write'
import { IS_TAURI } from '@/constants'

import { freeGitFolder, gitBinding, gitFileName, gitFolderName, GIT_FOLDER_SUFFIX } from './binding'
import { commitGitFile } from './commits'
import { gitInit, gitOpen } from './native'
import type { GitRepoInfo } from './schema'

/** A folder in no repository, waiting on the person's answer to starting one there. */
export interface GitInitChoice {
  readonly store: EditorStore
  readonly folder: string
  readonly name: string
}

/** The question the Start a repository dialog shows, if any. */
export const gitInitChoice = shallowRef<GitInitChoice | null>(null)

async function pickFolder(): Promise<string | null> {
  const picked = await open({
    directory: true,
    recursive: true,
    title: messageStores['work/git'].get().chooseFolderTitle
  })
  return typeof picked === 'string' ? picked : null
}

async function taken(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false
  )
}

/** Why a repository cannot take a commit now, in the person's words; null when it can. */
function repoRefusal(repo: GitRepoInfo): string | null {
  const t = messageStores['work/git'].get()
  if (repo.bare) return t.bareRepo({ repo: repo.name })
  if (repo.detached) return t.detachedHead({ repo: repo.name })
  if (repo.state !== 'clean') return t.repoBusy({ repo: repo.name })
  return null
}

/** Writes the tab's file into `folder` of `repo`, then makes its first commit. */
async function saveInto(
  store: EditorStore,
  folder: string,
  repo: GitRepoInfo,
  name: string
): Promise<boolean> {
  const t = messageStores['work/git'].get()
  const refusal = repoRefusal(repo)
  if (refusal) {
    toast.error(refusal)
    return false
  }
  const dir = await freeGitFolder(folder, name, taken)
  const binding = await writeDocumentTo(store, gitBinding(dir, repo.root), name)
  if (!binding) {
    toast.error(t.saveFailed)
    return false
  }
  try {
    await commitGitFile(store, { subject: t.addCommit({ name }) })
    toast.info(t.saved({ repo: repo.name, branch: repo.branch ?? 'main' }))
  } catch (error) {
    // Saved, not committed: the header says so, and the next version commits it.
    toast.warning(t.commitFailed({ error: errorMessage(error) }))
  }
  return true
}

/**
 * File › Save to a Git Folder…: picks a folder and saves the tab's file there. Answers whether it
 * was saved; a folder in no repository asks first, and saves once the person agrees.
 */
export async function saveToGitFolder(
  store: EditorStore,
  name = store.state.documentName || 'Untitled'
): Promise<boolean> {
  if (!IS_TAURI) return false
  const folder = await pickFolder()
  if (!folder) return false
  try {
    // The repository is found from where the file's folder will be, inside the folder picked.
    const repo = await gitOpen(`${folder.replace(/[\\/]+$/u, '')}/${gitFolderName(name)}`)
    if (!repo) {
      gitInitChoice.value = { store, folder, name }
      return false
    }
    return await saveInto(store, folder, repo, name)
  } catch (error) {
    toast.error(messageStores['work/git'].get().saveFailedWith({ error: errorMessage(error) }))
    return false
  }
}

/** The person agreed to start a repository in the folder: starts it, then saves there. */
export async function startRepositoryAndSave(): Promise<boolean> {
  const choice = gitInitChoice.value
  gitInitChoice.value = null
  if (!choice) return false
  try {
    const repo = await gitInit(choice.folder)
    return await saveInto(choice.store, choice.folder, repo, choice.name)
  } catch (error) {
    toast.error(messageStores['work/git'].get().saveFailedWith({ error: errorMessage(error) }))
    return false
  }
}

/** File › Open a Git Folder…: opens a `<Name>.tomadora` folder picked in a repository. */
export async function openGitFolder(): Promise<void> {
  if (!IS_TAURI) return
  const t = messageStores['work/git'].get()
  const picked = await open({ directory: true, recursive: true, title: t.openFolderTitle })
  if (typeof picked !== 'string') return
  const dir = picked.replace(/[\\/]+$/u, '')
  if (!dir.endsWith(GIT_FOLDER_SUFFIX)) {
    toast.error(t.notGitFile)
    return
  }
  try {
    const repo = await gitOpen(dir)
    if (!repo) {
      toast.error(t.notInRepository)
      return
    }
    // Loaded when asked: the tab modules reach this file's importers at boot.
    const { openStorageDocumentInNewTab } = await import('@/app/tabs')
    const name = gitFileName(dir)
    await openStorageDocumentInNewTab(
      { id: dir, name, updatedAt: new Date().toISOString() },
      gitBinding(dir, repo.root)
    )
  } catch (error) {
    toast.error(t.openFailedWith({ error: errorMessage(error) }))
  }
}
