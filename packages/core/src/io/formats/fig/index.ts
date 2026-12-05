export { readFigFile, parseFigFile, type ParseFigFileOptions } from './read'
export { madeDuplicateResourcesLocal } from './duplicate-resources'
export {
  exportFigFile,
  exportFigFileStream,
  setFigCanvasCompressor,
  type FigCanvasCompressor,
  type FigCanvasParts,
  type FigFileExtrasOptions
} from './write'
export {
  documentThumbnailSubject,
  figThumbnailPageId,
  type ThumbnailSubject
} from './thumbnail-page'
export {
  isReaderPagePending as isFigPagePending,
  pendingReaderPageOfNode as pendingFigPageOfNode,
  // The pages a room's edits name, at once.
  pendingReaderPagesOfNodes as pendingFigPagesOfNodes,
  populateFigPage,
  populateAllFigPages,
  // A document that follows a room loads whole before the room's layers reach it.
  populateWholeFigDocument,
  readerDiagnostics
} from '#core/kiwi/fig/session/document-state'
export { buildFontDigestMap } from '#core/kiwi/fig/node-change/font/digests'
export { stopFigReaderWorker } from '#core/kiwi/fig/population/client'
