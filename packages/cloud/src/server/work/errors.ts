/** Forevector: why the server refused a push to a project's space. */
export class WorkSpaceRefusedError extends Error {
  constructor(readonly reason: 'previews' | 'too-large' | 'invalid' | 'epoch') {
    super(`Space update refused: ${reason}`)
    this.name = 'WorkSpaceRefusedError'
  }
}
