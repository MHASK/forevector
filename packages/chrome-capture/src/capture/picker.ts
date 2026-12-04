/**
 * Picking one element of the page: the element under the pointer is outlined, a click takes it,
 * and Escape stops. The outline and the note at the top live in a shadow root of their own
 * element, which the page's styles do not reach and the capture leaves out.
 */

/** The element the picker's outline and note live in; the capture skips it. */
export const UI_TAG = 'tomadora-capture-ui'

const UI_STYLE = `
:host { all: initial; }
.outline {
  position: fixed; pointer-events: none; z-index: 2147483647;
  border: 2px solid #e8590c; background: #e8590c14; border-radius: 2px;
  transition: all 60ms linear;
}
.note {
  position: fixed; top: 12px; left: 50%; transform: translateX(-50%); z-index: 2147483647;
  font: 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  color: #fff; background: #1f1f1f; padding: 8px 12px; border-radius: 8px;
  box-shadow: 0 4px 16px #0000003d; pointer-events: none; white-space: nowrap;
}
`

export interface PickerOptions {
  /** The note shown while picking. */
  hint: string
  /** Takes the element clicked; runs within the click, so it may write the clipboard. */
  onPick: (element: Element) => void | Promise<void>
  /** Called once picking stops, picked or not. */
  onStop?: () => void
}

/** How long a note stays: long enough to read a short sentence. */
const NOTE_MS = 2400

/** The page's own picker, while one runs, so a second start only shows the first again. */
const running = new WeakMap<Document, () => void>()

/** Shows a short note at the top of the page for a moment, in the picker's own element. */
export function showNote(document: Document, text: string): void {
  const host = document.createElement(UI_TAG)
  const root = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = UI_STYLE
  const note = document.createElement('div')
  note.className = 'note'
  note.textContent = text
  root.append(style, note)
  document.documentElement.append(host)
  setTimeout(() => host.remove(), NOTE_MS)
}

/** Starts picking in `document`; returns a function that stops. */
export function startPicker(
  document: Document,
  { hint, onPick, onStop }: PickerOptions
): () => void {
  running.get(document)?.()
  const view = document.defaultView
  if (!view) return () => undefined
  const host = document.createElement(UI_TAG)
  const root = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = UI_STYLE
  const outline = document.createElement('div')
  outline.className = 'outline'
  outline.hidden = true
  const note = document.createElement('div')
  note.className = 'note'
  note.textContent = hint
  root.append(style, outline, note)
  document.documentElement.append(host)

  let hovered: Element | null = null
  const target = (event: MouseEvent): Element | null => {
    const found = document.elementFromPoint(event.clientX, event.clientY)
    return found && found !== host && !host.contains(found) ? found : null
  }
  const onMove = (event: MouseEvent) => {
    hovered = target(event)
    if (!hovered) {
      outline.hidden = true
      return
    }
    const box = hovered.getBoundingClientRect()
    outline.hidden = false
    Object.assign(outline.style, {
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`
    })
  }
  const swallow = (event: Event) => {
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  const onClick = (event: MouseEvent) => {
    swallow(event)
    const picked = target(event) ?? hovered
    stop()
    if (picked) void onPick(picked)
  }
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    swallow(event)
    stop()
  }
  const stop = () => {
    view.removeEventListener('mousemove', onMove, true)
    view.removeEventListener('click', onClick, true)
    view.removeEventListener('mousedown', swallow, true)
    view.removeEventListener('mouseup', swallow, true)
    view.removeEventListener('keydown', onKey, true)
    host.remove()
    running.delete(document)
    onStop?.()
  }
  view.addEventListener('mousemove', onMove, true)
  view.addEventListener('click', onClick, true)
  // A press is the page's own until the click: links and buttons must not act on it.
  view.addEventListener('mousedown', swallow, true)
  view.addEventListener('mouseup', swallow, true)
  view.addEventListener('keydown', onKey, true)
  running.set(document, stop)
  return stop
}
