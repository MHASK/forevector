import { useLocalStorage } from '@vueuse/core'

import { exportFigFile } from '@open-pencil/core/io/formats/fig'
import { errorMessage } from '@open-pencil/std/errors'
import { messageStores } from '@open-pencil/vue/i18n'

import { rememberFileHandle } from '@/app/forevector/file-recents'
import { toast } from '@/app/shell/ui'
import { activeTab, createDocumentTab, openFileInNewTab } from '@/app/tabs'

import { buildWelcomeGraph } from './build'
import { welcomeCopy } from './copy'

/**
 * Forevector: the welcome file, a starter design made once on each device after the first run.
 * It is a draft the person owns: the web view keeps it in its private file system and opens it
 * from there, so it saves back in place and shows in Home's Drafts like any file opened from a
 * handle. The desktop app does the same, since it may write no folder of its own choosing (only
 * files the person gave it), while its web view keeps a private file system as a browser does.
 * Where that storage cannot be written, as in an older web view, it opens as a new unsaved
 * document instead, which Save puts wherever the person likes.
 */

const FOLDER = 'welcome'
/** The file's name in the private file system, once made here. */
const made = useLocalStorage<string | null>('forevector:welcome-file', null)
/** Whether the first run already brought the welcome file, so finishing it again does not. */
const offered = useLocalStorage('forevector:welcome-offered', false)

function keepsFiles(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'storage' in navigator &&
    'getDirectory' in navigator.storage &&
    typeof FileSystemFileHandle !== 'undefined' &&
    'createWritable' in FileSystemFileHandle.prototype
  )
}

async function folder(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory()
  return root.getDirectoryHandle(FOLDER, { create: true })
}

/** The welcome file made here before, or null when there is none to open. */
async function keptFile(): Promise<FileSystemFileHandle | null> {
  const name = made.value
  if (!name || !keepsFiles()) return null
  try {
    return await (await folder()).getFileHandle(name)
  } catch {
    return null
  }
}

/**
 * Text is sized by an editor canvas, so the file is built while one is open: the one in front,
 * or a new empty design, which the welcome file then takes the place of.
 */
async function measuringCanvas(): Promise<void> {
  const tab = activeTab.value
  if (tab?.kind === 'document') {
    await tab.store.canvasReady
    return
  }
  await createDocumentTab('design').store.canvasReady
}

interface WelcomeFile {
  file: File
  handle: FileSystemFileHandle | null
}

/** Builds the file and keeps it where it can be kept. */
async function makeFile(): Promise<WelcomeFile> {
  await measuringCanvas()
  const copy = welcomeCopy()
  const documentName = copy.t.fileName({ product: copy.product })
  const name = `${documentName.replaceAll(/[\\/:*?"<>|]/gu, ' ').trim()}.fig`
  const { graph, pageId } = await buildWelcomeGraph(copy)
  const bytes = new Uint8Array(await exportFigFile(graph, { documentName, pageId }))
  if (!keepsFiles()) return { file: new File([bytes], name), handle: null }
  const handle = await (await folder()).getFileHandle(name, { create: true })
  const writable = await handle.createWritable()
  await writable.write(bytes)
  await writable.close()
  made.value = name
  return { file: await handle.getFile(), handle }
}

/** Opens the welcome file, making it first if this device has none. */
export async function openWelcomeFile(): Promise<void> {
  const kept = await keptFile()
  const { file, handle } = kept ? { file: await kept.getFile(), handle: kept } : await makeFile()
  await openFileInNewTab(file, handle ? { handle } : {})
}

/**
 * Makes the welcome file and lists it in Drafts without opening it, for a first run that ended by
 * opening another file. Nothing happens where it cannot be kept, or once it exists.
 */
export async function keepWelcomeFile(): Promise<void> {
  if (!keepsFiles() || (await keptFile())) return
  const { handle, file } = await makeFile()
  if (!handle) return
  const name = file.name.replace(/\.fig$/u, '')
  await rememberFileHandle(handle, { name, kind: 'design' })
}

function reportOpenFailure(error: unknown): void {
  console.error('[Welcome] Could not open the welcome file:', error)
  toast.error(messageStores.welcome.get().openFailed({ error: errorMessage(error) }))
}

export function openWelcomeFileFromMenu(): void {
  openWelcomeFile().catch(reportOpenFailure)
}

/**
 * The end of the first run, once per device: the welcome file opens next, or, when the run ended
 * by opening another file, is only made and listed in Drafts.
 */
export function welcomeAfterFirstRun({ open }: { open: boolean }): void {
  if (offered.value) return
  offered.value = true
  if (open) {
    openWelcomeFile().catch(reportOpenFailure)
    return
  }
  keepWelcomeFile().catch((error: unknown) => {
    console.warn('[Welcome] Could not make the welcome file:', error)
  })
}
