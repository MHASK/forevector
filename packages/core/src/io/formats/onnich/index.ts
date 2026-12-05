/** The `.tomadora` folder format, a document as a folder of text a git repository diffs. */
export { onnichFormat } from './adapter'
export { ONNICH_EXTENSION, ONNICH_FORMAT_VERSION } from './constants'
export { decodeOnnichFolder, type OnnichFileReader, type OnnichReadResult } from './decode'
export { encodeOnnichFolder, type OnnichFile } from './encode'
export { OnnichFormatError, type OnnichFormatErrorCode } from './errors'
export {
  FOLDER_MIGRATIONS,
  migrateFolder,
  type FolderMigration,
  type ParsedFolder
} from './migrations'
export { isOnnichDocumentPath, isOnnichFolderName } from './names'
