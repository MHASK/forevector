/**
 * How long the pieces of a page load may take this thread between two frames. They
 * arrive back to back, and taken one after another as they came they held frames back by 100 ms,
 * the longest the browser lets a frame wait for tasks; past this they wait for the next frame.
 */
const PIECES_MS_PER_FRAME = 8
/**
 * The longest a waiting piece waits for a frame. A page that draws none in that time, as a hidden
 * one, takes its pieces as they come until it draws one again.
 */
const FRAME_WAIT_MS = 100

/**
 * Hands `receive` each message's data in the order they came, at once while this
 * frame has time for it and otherwise once the next frame has drawn. A message's data is read,
 * which copies it in, only as it is handed on, so messages waiting cost the frame nothing.
 */
export function pacedMessages<T>(receive: (data: T) => void): (event: MessageEvent<T>) => void {
  const waiting: MessageEvent<T>[] = []
  let spent = 0
  let frameAsked = false
  let resuming = false
  let framesStopped = false
  const drawsFrames = () => typeof requestAnimationFrame === 'function' && !framesStopped
  const frameDrawn = () => {
    frameAsked = false
    framesStopped = false
    spent = 0
  }
  const resume = () => {
    resuming = false
    spent = 0
    drain()
  }
  const waitForFrame = () => {
    resuming = true
    let done = false
    const go = (drawn: boolean) => {
      if (done) return
      done = true
      framesStopped = !drawn
      // A frame's callbacks run before it draws; the pieces go on once it has.
      setTimeout(resume)
    }
    requestAnimationFrame(() => go(true))
    setTimeout(() => go(false), FRAME_WAIT_MS)
  }
  const drain = () => {
    while (waiting.length > 0) {
      if (spent >= PIECES_MS_PER_FRAME && drawsFrames()) return waitForFrame()
      const event = waiting.shift()
      if (!event) return
      const started = performance.now()
      receive(event.data)
      spent += performance.now() - started
      if (!frameAsked && drawsFrames()) {
        frameAsked = true
        requestAnimationFrame(frameDrawn)
      }
    }
  }
  return (event) => {
    waiting.push(event)
    if (!resuming) drain()
  }
}
