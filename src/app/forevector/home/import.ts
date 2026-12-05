/**
 * Home's Import, as Figma's file browser has it: pick or drop design files, `.fig` and
 * `.sketch` first among every kind the app reads, and each lands in the place Home shows. On a
 * team server's workspace, or in the storage bucket, the file is uploaded there as a new document,
 * filed under the project Home shows in that workspace, if it shows one;
 * elsewhere it stays the file it is, listed in Recents and Drafts. The first opens in a tab.
 */
import { uniq } from 'es-toolkit/array'
import { basename } from 'pathe'

import {
  BUILTIN_IO_FORMATS,
  documentKindOfFile,
  IORegistry,
  ONNICH_EXTENSION
} from '@onnich/core/io'
import { errorMessage, isAbortError } from '@onnich/std/errors'
import { messageStores } from '@onnich/vue/i18n'

import { fileInHomeProject, isCoordinationOnlyPlace } from '@/app/cloud/integration'
import type { EditorStore } from '@/app/editor/session'
import { rememberFileHandle } from '@/app/forevector/file-recents'
import { runImport, UnreadableImportError, type ImportSource } from '@/app/forevector/import-run'
import { offersKind } from '@/app/forevector/kinds'
import { savePlacing } from '@/app/forevector/versions/app/placed'
import type { StorageLocation } from '@/app/integrations/storage'
import { rememberRecentStorageDocument } from '@/app/recent-files'
import {
  chooseTauriOpenPaths,
  DOM_DOCUMENT_EXTENSIONS,
  isDOMDocumentFile,
  openFileFromPath,
  readTauriDesignFile
} from '@/app/shell/menu/files'
import { toast, type ToastHandle } from '@/app/shell/ui'
import { closeTab, getTabForStore, getTabsSnapshot, openFileInNewTab, switchTab } from '@/app/tabs'
import { isTauri } from '@/app/tauri/env'

// A `.tomadora` folder is a git folder's file, opened from there (`git/`), not imported.
const io = new IORegistry(
  BUILTIN_IO_FORMATS.filter((format) => !format.extensions.includes(ONNICH_EXTENSION))
)

/**
 * What the picker offers: every format read as a file of a kind Forevector makes, `.fig` and
 * `.sketch` first. A board or slides file (`.jam`, `.deck`) is left out while those are not
 * offered, though one dropped still opens, as files of every kind do.
 */
export const IMPORT_EXTENSIONS = uniq([
  'fig',
  'sketch',
  ...io.listReadableFormats().flatMap((format) => format.extensions),
  ...DOM_DOCUMENT_EXTENSIONS
]).filter((extension) => {
  const kind = documentKindOfFile(`file.${extension}`)
  return kind === undefined || offersKind(kind)
})
const IMPORT_SUFFIXES = IMPORT_EXTENSIONS.map((extension): `.${string}` => `.${extension}`)

export function importable(name: string): boolean {
  return io.findReader(name) !== null || isDOMDocumentFile(name)
}

const messages = () => messageStores.files.get()

/** The files the person picks, or none when they cancel. */
export async function pickImportSources(): Promise<ImportSource[]> {
  if (isTauri()) {
    const paths = await chooseTauriOpenPaths()
    return paths.map((path) => ({ name: basename(path) || path, path }))
  }
  if (window.showOpenFilePicker) {
    try {
      const handles = await window.showOpenFilePicker({
        multiple: true,
        types: [
          {
            description: messages().importFilter,
            accept: { 'application/octet-stream': IMPORT_SUFFIXES }
          }
        ]
      })
      return await Promise.all(
        handles.map(async (handle) => ({
          name: handle.name,
          file: await handle.getFile(),
          handle
        }))
      )
    } catch (error) {
      if (isAbortError(error)) return []
      // The page cannot show the picker, as in a frame: the file input still can.
    }
  }
  return pickWithInput()
}

function pickWithInput(): Promise<ImportSource[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.accept = IMPORT_SUFFIXES.join(',')
    input.addEventListener('change', () => {
      resolve([...(input.files ?? [])].map((file) => ({ name: file.name, file })))
    })
    input.addEventListener('cancel', () => resolve([]))
    input.click()
  })
}

/** A handle lets the file be opened again from Recents; only Chromium gives one. */
async function droppedHandle(item: DataTransferItem): Promise<FileSystemFileHandle | undefined> {
  try {
    const handle = await item.getAsFileSystemHandle?.()
    return handle instanceof FileSystemFileHandle ? handle : undefined
  } catch {
    return undefined
  }
}

/**
 * The dropped files and their handles. The drag data is readable only while the drop event runs,
 * so every file and handle is asked for before anything awaits.
 */
export function droppedSources(transfer: DataTransfer): Promise<ImportSource[]> {
  const taken: Promise<ImportSource>[] = []
  for (const item of transfer.items) {
    if (item.kind !== 'file') continue
    const file = item.getAsFile()
    if (!file) continue
    const handle = droppedHandle(item)
    taken.push(handle.then((found) => ({ name: file.name, file, handle: found })))
  }
  return Promise.all(taken)
}

/** Reads a source into a tab; one bound to its file is listed in Recents as it opens. */
async function openSource(source: ImportSource, keepSource: boolean): Promise<EditorStore> {
  if (source.path) {
    if (!keepSource) return openFileInNewTab(await readTauriDesignFile(source.path))
    const store = await openFileFromPath(source.path)
    if (!store) throw new Error(messages().importUnreadable)
    return store
  }
  if (!source.file) throw new Error(messages().importUnreadable)
  const handle = keepSource ? source.handle : undefined
  return openFileInNewTab(source.file, { handle })
}

/** Imports one batch; a second waits for the first, so their tabs and progress do not mix. */
async function importBatch(sources: ImportSource[], target: StorageLocation | null) {
  const files = messages()
  // Only tabs this import opened close again: a file already open keeps its tab.
  const before = new Set(getTabsSnapshot().map((tab) => tab.id))
  let shown: ToastHandle | null = null
  await runImport<EditorStore>(sources, target !== null, {
    readable: importable,
    async open(source, keepSource) {
      return openSource(source, keepSource)
    },
    async upload(store) {
      // The stored copy branches from its next edit (versions/app/placed.ts).
      if (!target || !(await savePlacing(store, () => store.saveFigFileToStorage(target))))
        throw new Error(files.importUploadFailed)
      const binding = store.getStorageBinding()
      if (!binding) return
      rememberRecentStorageDocument(binding, store.state.documentName, store.state.documentKind)
      await fileInHomeProject(target, binding.documentId)
    },
    async remember(source, store) {
      if (!source.handle) return
      await rememberFileHandle(source.handle, {
        name: store.state.documentName,
        kind: store.state.documentKind
      })
    },
    async close(store) {
      const tab = getTabForStore(store)
      if (tab && !before.has(tab.id)) await closeTab(tab.id, 'discard')
    },
    focus(store) {
      const tab = getTabForStore(store)
      if (tab) switchTab(tab.id)
    },
    progress(done, total, name) {
      if (done === total) {
        shown?.dismiss()
        return
      }
      const message = files.importProgress({ name })
      const amount = { value: done, max: total }
      const label = files.importCount({ done: done + 1, total })
      if (shown) shown.update({ message, progress: amount, progressLabel: label })
      else shown = toast.startProgress(message, { progress: amount, progressLabel: label })
    },
    failed(name, error) {
      console.error(`[Import] Could not import ${name}:`, error)
      const reason =
        error instanceof UnreadableImportError ? files.importUnreadable : errorMessage(error)
      toast.error(files.importFileFailed({ name, error: reason }))
    }
  })
}

let queue: Promise<void> = Promise.resolve()

/** Imports files into `target`, the place Home shows, or as local files when it is null. */
export function importIntoHome(
  sources: ImportSource[],
  target: StorageLocation | null
): Promise<void> {
  if (sources.length === 0) return Promise.resolve()
  // A team server that stores no team files keeps none: imports open as files on this device.
  const place = isCoordinationOnlyPlace(target) ? null : target
  const run = queue.then(() => importBatch(sources, place))
  queue = run.catch(() => undefined)
  return run
}

/** Home's Import and its drops, landing in `target()`: the place Home shows when they come. */
export function useHomeImport(target: () => StorageLocation | null) {
  function report(error: unknown) {
    console.error('[Import] Import failed:', error)
    toast.error(
      messages().importFileFailed({ name: messages().importLabel, error: errorMessage(error) })
    )
  }
  return {
    pick() {
      void pickImportSources()
        .then((sources) => importIntoHome(sources, target()))
        .catch(report)
    },
    /** Call from the drop event itself, as its files are readable only then. */
    drop(transfer: DataTransfer) {
      void droppedSources(transfer)
        .then((sources) => importIntoHome(sources, target()))
        .catch(report)
    }
  }
}
