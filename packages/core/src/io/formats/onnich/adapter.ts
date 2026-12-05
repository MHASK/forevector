/**
 * The `.tomadora` folder as an IO format. A host hands it the folder's
 * `document.json` as `data` and reads every other file through `readAsset`, relative to the
 * folder; writing gives `document.json` as `data` and every other file as an asset at its path.
 * It is never offered as an export: a folder is a place a document is saved to, which the app's
 * storage choice picks, not a file to download.
 */
import type { IOFormatAdapter } from '#core/io/types'

import { DOCUMENT_FILE, ONNICH_EXTENSION, ONNICH_FORMAT_ID } from './constants'
import { decodeOnnichFolder } from './decode'
import { encodeOnnichFolder } from './encode'
import { isOnnichDocumentPath, isOnnichFolderName } from './names'

export const onnichFormat: IOFormatAdapter<'tomadora'> = {
  id: ONNICH_FORMAT_ID,
  label: 'Onnich Folder',
  role: 'native-document',
  category: 'document',
  extensions: [ONNICH_EXTENSION],
  mimeTypes: [],
  support: {
    readDocument: true,
    writeDocument: true
  },
  matchesFile(fileName) {
    return isOnnichFolderName(fileName) || isOnnichDocumentPath(fileName)
  },
  async readDocument(input) {
    const { graph } = await decodeOnnichFolder(async (path) =>
      path === DOCUMENT_FILE ? input.data : ((await input.readAsset?.(path)) ?? null)
    )
    return { graph, sourceFormat: ONNICH_FORMAT_ID }
  },
  async writeDocument(graph) {
    const files = encodeOnnichFolder(graph)
    const manifest = files.find((file) => file.path === DOCUMENT_FILE)
    return {
      format: ONNICH_FORMAT_ID,
      mimeType: 'application/json',
      extension: ONNICH_EXTENSION,
      data: manifest?.data ?? '',
      encoding: 'utf8',
      assets: files
        .filter((file) => file.path !== DOCUMENT_FILE)
        .map((file) => ({ path: file.path, content: file.data }))
    }
  }
}
