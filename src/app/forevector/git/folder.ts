/**
 * Forevector: a document as its `<Name>.tomadora` folder and back, through Core's text format
 * (`@open-pencil/core/io`, the `tomadora` format), and the folder read from or written to disk
 * through the desktop app's git commands.
 */
import {
  decodeTomadoraFolder,
  encodeTomadoraFolder,
  type TomadoraFile,
  type TomadoraReadResult
} from '@open-pencil/core/io'
import { populateWholeFigDocument } from '@open-pencil/core/io/formats/fig'
import type { SceneGraph } from '@open-pencil/scene-graph'

import { gitReadFolder, gitReadTree, gitWriteFolder } from './native'
import type { GitWriteResult } from './schema'

/** The document's folder, every page in it: pages a `.fig` had not loaded yet load first. */
export function folderFilesOf(graph: SceneGraph): TomadoraFile[] {
  populateWholeFigDocument(graph)
  return encodeTomadoraFolder(graph)
}

/** A document from its folder's files, by their path in it. */
export function graphFromFolderFiles(
  files: ReadonlyMap<string, Uint8Array>
): Promise<TomadoraReadResult> {
  return decodeTomadoraFolder((path) => Promise.resolve(files.get(path) ?? null))
}

/** Writes the document into its folder, rewriting only the files that changed. */
export function writeGitDocument(dir: string, graph: SceneGraph): Promise<GitWriteResult> {
  return gitWriteFolder(dir, folderFilesOf(graph))
}

/** The document as its folder holds it on disk now. */
export async function readGitDocument(dir: string): Promise<TomadoraReadResult> {
  return graphFromFolderFiles(await gitReadFolder(dir))
}

/** The document as its folder was at `rev`, for a past version. */
export async function readGitDocumentAt(dir: string, rev: string): Promise<TomadoraReadResult> {
  return graphFromFolderFiles(await gitReadTree(dir, rev))
}

/** Whether a write changed anything on disk. */
export function wroteChanges(result: GitWriteResult): boolean {
  return result.written.length > 0 || result.removed.length > 0
}
