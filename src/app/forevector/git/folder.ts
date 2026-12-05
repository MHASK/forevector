/**
 * A document as its `<Name>.tomadora` folder and back, through Core's text format
 * (`@onnich/core/io`, the `onnich` format), and the folder read from or written to disk
 * through the desktop app's git commands.
 */
import {
  decodeOnnichFolder,
  encodeOnnichFolder,
  type OnnichFile,
  type OnnichReadResult
} from '@onnich/core/io'
import { populateWholeFigDocument } from '@onnich/core/io/formats/fig'
import type { SceneGraph } from '@onnich/scene-graph'

import { gitReadFolder, gitReadTree, gitWriteFolder } from './native'
import type { GitWriteResult } from './schema'

/** The document's folder, every page in it: pages a `.fig` had not loaded yet load first. */
export function folderFilesOf(graph: SceneGraph): OnnichFile[] {
  populateWholeFigDocument(graph)
  return encodeOnnichFolder(graph)
}

/** A document from its folder's files, by their path in it. */
export function graphFromFolderFiles(
  files: ReadonlyMap<string, Uint8Array>
): Promise<OnnichReadResult> {
  return decodeOnnichFolder((path) => Promise.resolve(files.get(path) ?? null))
}

/** Writes the document into its folder, rewriting only the files that changed. */
export function writeGitDocument(dir: string, graph: SceneGraph): Promise<GitWriteResult> {
  return gitWriteFolder(dir, folderFilesOf(graph))
}

/** The document as its folder holds it on disk now. */
export async function readGitDocument(dir: string): Promise<OnnichReadResult> {
  return graphFromFolderFiles(await gitReadFolder(dir))
}

/** The document as its folder was at `rev`, for a past version. */
export async function readGitDocumentAt(dir: string, rev: string): Promise<OnnichReadResult> {
  return graphFromFolderFiles(await gitReadTree(dir, rev))
}

/** Whether a write changed anything on disk. */
export function wroteChanges(result: GitWriteResult): boolean {
  return result.written.length > 0 || result.removed.length > 0
}
