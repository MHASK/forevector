/**
 * Forevector: an HTML project, the selection (a frame, or several layers) or a page as a web page
 * in a zip: `index.html`, its stylesheet and the pictures it shows as files beside it in
 * `index.assets/`, all in one folder named after what was exported. It is the HTML export the
 * Export section makes, standalone with its assets in files. Fonts are named, not shipped, so
 * nothing is fetched from a font host; the page shows them where they are installed.
 */
import { zipSync, type Zippable } from 'fflate'

import {
  BUILTIN_IO_FORMATS,
  IORegistry,
  type ExportRequest,
  type HTMLExportOptions
} from '@open-pencil/core/io'
import type { SceneGraph } from '@open-pencil/scene-graph'
import { errorMessage } from '@open-pencil/std/errors'
import { messageStores } from '@open-pencil/vue/i18n'

import { getExportBaseName, getExportBytes, type ExportedFile } from '@/app/document/export/files'
import type { EditorStore } from '@/app/editor/active-store'
import { toast } from '@/app/shell/ui'

const io = new IORegistry(BUILTIN_IO_FORMATS)

/** The page file; its assets go in `index.assets/` beside it, as the export names them. */
const ENTRY = 'index.html'

const PROJECT_OPTIONS: HTMLExportOptions = {
  html: 'standalone',
  style: 'inline',
  assets: 'external',
  fonts: 'none'
}

/** A file of the project, at its path inside the project's folder. */
export interface HTMLProjectFile {
  path: string
  content: Uint8Array
}

/**
 * One path segment as a zip entry may hold it: no separators, control characters, parent
 * references or leading dots, so no entry lands outside the folder. Null when nothing is left.
 */
export function safeSegment(segment: string): string | null {
  const cleaned = Array.from(segment)
    .filter((char) => {
      const code = char.charCodeAt(0)
      return code >= 0x20 && code !== 0x7f
    })
    .join('')
    .replace(/[/\\:*?"<>|]+/g, '_')
    .replace(/^[.\s]+/, '')
    .trim()
  return cleaned.length > 0 && cleaned !== '..' ? cleaned : null
}

/** `path` inside `folder`, each segment made safe; null for a path with no safe name left. */
export function projectEntry(folder: string, path: string): string | null {
  const segments = path.split(/[/\\]+/).filter((segment) => segment !== '' && segment !== '.')
  const safe = segments.map(safeSegment)
  if (safe.length === 0 || safe.some((segment) => segment === null)) return null
  return [folder, ...safe].join('/')
}

/** The folder a project unpacks into, named after what was exported. */
function projectFolder(graph: SceneGraph, target: ExportRequest['target']): string {
  return safeSegment(getExportBaseName(graph, target)) ?? 'export'
}

/** The project's files for `target`: the page first, then its stylesheet and pictures. */
export async function htmlProjectFiles(
  graph: SceneGraph,
  target: ExportRequest['target']
): Promise<{ folder: string; files: HTMLProjectFile[] }> {
  const result = await io.exportContent('html', { graph, target, fileName: ENTRY }, PROJECT_OPTIONS)
  const files: HTMLProjectFile[] = [{ path: ENTRY, content: getExportBytes(result.data) }]
  for (const asset of result.assets ?? []) {
    files.push({ path: asset.path, content: getExportBytes(asset.content) })
  }
  return { folder: projectFolder(graph, target), files }
}

/** The project for `target` as one zip, ready to save as an exported file. */
export async function htmlProjectZip(
  graph: SceneGraph,
  target: ExportRequest['target']
): Promise<ExportedFile> {
  const { folder, files } = await htmlProjectFiles(graph, target)
  const entries: Zippable = {}
  for (const file of files) {
    const entry = projectEntry(folder, file.path)
    if (entry && !(entry in entries)) entries[entry] = file.content
  }
  return {
    bytes: zipSync(entries),
    fileName: `${folder}.zip`,
    format: 'ZIP',
    ext: '.zip',
    mime: 'application/zip'
  }
}

/** What exporting a project needs from a document's store. */
export type HTMLProjectStore = Pick<EditorStore, 'graph' | 'state' | 'exportTargets'>

/** What a project is made of: the selection, or the page on screen when nothing is selected. */
export function htmlProjectTarget(store: Pick<EditorStore, 'state'>): ExportRequest['target'] {
  const ids = [...store.state.selectedIds]
  return ids.length > 0
    ? { scope: 'selection', nodeIds: ids }
    : { scope: 'page', pageId: store.state.currentPageId }
}

/**
 * Saves the selection, or the page when nothing is selected, as an HTML project, where the person
 * picks; whether it was saved. A failure says why.
 */
export async function exportHTMLProject(store: HTMLProjectStore): Promise<boolean> {
  try {
    const zip = await htmlProjectZip(store.graph, htmlProjectTarget(store))
    return await store.exportTargets([], [zip])
  } catch (error) {
    toast.error(messageStores.files.get().htmlProjectFailed({ error: errorMessage(error) }))
    return false
  }
}
