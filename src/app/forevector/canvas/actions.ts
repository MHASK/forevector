import { computed, shallowRef } from 'vue'

/**
 * What the canvas's file menu does: open a folder, save to one, start over; and how the file's
 * saving reads under its name.
 */
import { errorMessage, isAbortError } from '@open-pencil/std/errors'

import { IS_TAURI } from '@/constants'

import { fvMessages } from '../messages'
import { canPickFolder, pickFolder } from './browser'
import { cloudCanvasSaveState, viewOnly } from './cloud'
import { nativeFolderName, pickNativeFolder } from './native'
import {
  newProject,
  openDirectoryProject,
  openNativeProject,
  saveProjectTo,
  saveProjectToNative
} from './project'
import { rememberCanvas } from './recents'
import { openProject, project, projectError, saveState } from './state'

export const busy = shallowRef(false)

export async function runProjectTask(task: () => Promise<void>): Promise<void> {
  busy.value = true
  projectError.value = null
  try {
    await task()
  } catch (error) {
    if (!isAbortError(error)) projectError.value = errorMessage(error)
  } finally {
    busy.value = false
  }
}

/** Whether folders can be opened here: a browser with a folder picker, or the desktop app. */
export const canOpenFolders = canPickFolder || IS_TAURI

export function openFolder(): void {
  void runProjectTask(async () => {
    if (IS_TAURI) {
      const folder = await pickNativeFolder()
      if (folder) openProject(await openNativeProject(folder))
      return
    }
    openProject(await openDirectoryProject(await pickFolder()))
  })
}

export function saveToFolder(): void {
  const current = project.value
  if (!current) return
  void runProjectTask(async () => {
    if (IS_TAURI) {
      const folder = await pickNativeFolder()
      if (!folder) return
      await saveProjectToNative(current, folder)
    } else await saveProjectTo(current, await pickFolder())
    saveState.value = 'saved'
    // Saved somewhere it can be opened again from, it goes on Recents.
    await rememberCanvas(current)
  })
}

export function newCanvas(): void {
  openProject(newProject())
}

/** Where the file lives, as Figma's "Drafts" line under the name says. */
export const fileLocation = computed(() => {
  const source = project.value?.source
  if (source?.kind === 'directory') return source.folder.name
  if (source?.kind === 'native') return nativeFolderName(source.folder)
  if (source?.kind === 'store') return source.store.location
  if (source?.kind === 'url')
    return source.bridge?.folder ?? new URL(source.base, location.href).host
  return fvMessages.drafts
})

export const saveLabel = computed(() => {
  // A team canvas says how its last send to the server went, or that it is only to look at.
  if (viewOnly.value) return 'View only'
  const cloud = cloudCanvasSaveState.value
  switch (cloud ?? saveState.value) {
    case 'saved':
      return 'Saved'
    case 'saving':
      return 'Saving…'
    case 'unsaved':
      return 'Unsaved changes'
    case 'failed':
      return 'Couldn’t save'
    default:
      return 'Not saved to a folder'
  }
})
