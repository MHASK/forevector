/**
 * Forevector: the `.tomadora` folder as an IO format. A host hands it the folder's
 * `document.json` as `data` and reads every other file through `readAsset`, relative to the
 * folder; writing gives `document.json` as `data` and every other file as an asset at its path.
 * It is never offered as an export: a folder is a place a document is saved to, which the app's
 * storage choice picks, not a file to download.
 */
import type { IOFormatAdapter } from '#core/io/types'

import { DOCUMENT_FILE, TOMADORA_EXTENSION, TOMADORA_FORMAT_ID } from './constants'
import { decodeTomadoraFolder } from './decode'
import { encodeTomadoraFolder } from './encode'
import { isTomadoraDocumentPath, isTomadoraFolderName } from './names'

export const tomadoraFormat: IOFormatAdapter<'tomadora'> = {
  id: TOMADORA_FORMAT_ID,
  label: 'Tomadora Folder',
  role: 'native-document',
  category: 'document',
  extensions: [TOMADORA_EXTENSION],
  mimeTypes: [],
  support: {
    readDocument: true,
    writeDocument: true
  },
  matchesFile(fileName) {
    return isTomadoraFolderName(fileName) || isTomadoraDocumentPath(fileName)
  },
  async readDocument(input) {
    const { graph } = await decodeTomadoraFolder(async (path) =>
      path === DOCUMENT_FILE ? input.data : ((await input.readAsset?.(path)) ?? null)
    )
    return { graph, sourceFormat: TOMADORA_FORMAT_ID }
  },
  async writeDocument(graph) {
    const files = encodeTomadoraFolder(graph)
    const manifest = files.find((file) => file.path === DOCUMENT_FILE)
    return {
      format: TOMADORA_FORMAT_ID,
      mimeType: 'application/json',
      extension: TOMADORA_EXTENSION,
      data: manifest?.data ?? '',
      encoding: 'utf8',
      assets: files
        .filter((file) => file.path !== DOCUMENT_FILE)
        .map((file) => ({ path: file.path, content: file.data }))
    }
  }
}
