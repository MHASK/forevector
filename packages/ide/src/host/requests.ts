/** Requests sent to the page and waiting for its answer, each refused if none comes in time. */
export class PendingRequests<T> {
  private next = 1
  private readonly waiting = new Map<
    number,
    {
      resolve: (value: T) => void
      reject: (error: Error) => void
      timer: ReturnType<typeof setTimeout>
    }
  >()

  constructor(
    private readonly timeoutMs: number,
    private readonly timeoutMessage: string
  ) {}

  /** A new request's id, and the answer it waits for. */
  create(): { id: number; answer: Promise<T> } {
    const id = this.next++
    const answer = new Promise<T>((resolve, reject) => {
      const timer = setTimeout(
        () => this.reject(id, new Error(this.timeoutMessage)),
        this.timeoutMs
      )
      this.waiting.set(id, { resolve, reject, timer })
    })
    return { id, answer }
  }

  resolve(id: number, value: T): void {
    const request = this.waiting.get(id)
    if (!request) return
    this.waiting.delete(id)
    clearTimeout(request.timer)
    request.resolve(value)
  }

  reject(id: number, error: Error): void {
    const request = this.waiting.get(id)
    if (!request) return
    this.waiting.delete(id)
    clearTimeout(request.timer)
    request.reject(error)
  }

  /** Refuses every request still waiting, as when the page goes away. */
  rejectAll(error: Error): void {
    for (const id of this.waiting.keys()) this.reject(id, error)
  }
}

/** A minimal event, as the editor's `Event`: listeners added, each removed by its disposable. */
export class Emitter<T> {
  private readonly listeners = new Set<(event: T) => unknown>()

  readonly event = (listener: (event: T) => unknown) => {
    this.listeners.add(listener)
    return { dispose: () => this.listeners.delete(listener) }
  }

  fire(event: T): void {
    for (const listener of this.listeners) listener(event)
  }
}
