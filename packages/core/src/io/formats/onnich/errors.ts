/** Why a `.tomadora` folder could not be read. */
export type OnnichFormatErrorCode =
  | 'invalid'
  | 'conflict-markers'
  | 'missing-file'
  | 'unsafe-path'
  | 'too-large'

export class OnnichFormatError extends Error {
  readonly code: OnnichFormatErrorCode
  /** The folder-relative file at fault, when one is. */
  readonly path: string | null

  constructor(code: OnnichFormatErrorCode, message: string, path: string | null = null) {
    super(path ? `${path}: ${message}` : message)
    this.name = 'OnnichFormatError'
    this.code = code
    this.path = path
  }
}
