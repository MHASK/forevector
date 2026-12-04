/** Forevector: why a `.tomadora` folder could not be read. */
export type TomadoraFormatErrorCode =
  | 'invalid'
  | 'conflict-markers'
  | 'missing-file'
  | 'unsafe-path'
  | 'too-large'

export class TomadoraFormatError extends Error {
  readonly code: TomadoraFormatErrorCode
  /** The folder-relative file at fault, when one is. */
  readonly path: string | null

  constructor(code: TomadoraFormatErrorCode, message: string, path: string | null = null) {
    super(path ? `${path}: ${message}` : message)
    this.name = 'TomadoraFormatError'
    this.code = code
    this.path = path
  }
}
