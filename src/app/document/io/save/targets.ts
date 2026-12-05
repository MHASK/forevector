import { save } from '@tauri-apps/plugin-dialog'

import { DOCUMENT_EXTENSIONS } from '@onnich/core/io'
import type { DocumentKind } from '@onnich/scene-graph'
import { isAbortError } from '@onnich/std/errors'

import { pickBrowserSaveFile } from '@/app/document/io/capability'
import { saveAsFileName } from '@/app/document/io/names'

/** What the save dialog calls a document's file type. */
// Neutral names, as the app names no other product (CLAUDE.md).
const FILE_TYPE_NAMES: Readonly<Record<DocumentKind, string>> = {
  design: 'Design file (.fig)',
  board: 'Board (.jam)',
  slides: 'Slides (.deck)'
}

// The dialogs offer the document's own name (`saveAsFileName`), not "Untitled".
export async function chooseTauriFigSavePath(kind: DocumentKind, name: string) {
  return save({
    defaultPath: saveAsFileName(name, kind),
    filters: [{ name: FILE_TYPE_NAMES[kind], extensions: [DOCUMENT_EXTENSIONS[kind]] }]
  })
}

export async function chooseBrowserFigSaveHandle(kind: DocumentKind, name: string) {
  try {
    return await pickBrowserSaveFile({
      suggestedName: saveAsFileName(name, kind),
      types: [
        {
          description: FILE_TYPE_NAMES[kind],
          accept: { 'application/octet-stream': [`.${DOCUMENT_EXTENSIONS[kind]}`] }
        }
      ]
    })
  } catch (error) {
    if (isAbortError(error)) return null
    throw error
  }
}
