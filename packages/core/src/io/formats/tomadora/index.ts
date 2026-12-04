/** Forevector: the `.tomadora` folder format, a document as a folder of text a git repository diffs. */
export { tomadoraFormat } from './adapter'
export { TOMADORA_EXTENSION, TOMADORA_FORMAT_VERSION } from './constants'
export { decodeTomadoraFolder, type TomadoraFileReader, type TomadoraReadResult } from './decode'
export { encodeTomadoraFolder, type TomadoraFile } from './encode'
export { TomadoraFormatError, type TomadoraFormatErrorCode } from './errors'
export {
  FOLDER_MIGRATIONS,
  migrateFolder,
  type FolderMigration,
  type ParsedFolder
} from './migrations'
export { isTomadoraDocumentPath, isTomadoraFolderName } from './names'
