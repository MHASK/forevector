import { shallowRef, watch, type EffectScope, type Ref } from 'vue'

interface PanelScope {
  scope: EffectScope
  active: Readonly<Ref<boolean>>
}

/** Forevector: the scopes of the components in retained panels, while they are mounted. */
const panelScopes = new Set<PanelScope>()
/** The scopes paused until the canvas's next frame is shown. */
let waiting: PanelScope[] | null = null
/** Whether a press waits for the canvas's next frame to be shown. */
const pressShowing = shallowRef(false)

/** Registers a retained panel component's scope; returns its unregistration. */
export function registerPanelScope(scope: EffectScope, active: Readonly<Ref<boolean>>): () => void {
  const entry = { scope, active }
  panelScopes.add(entry)
  return () => panelScopes.delete(entry)
}

/**
 * Forevector: lets the canvas show a press, such as the selection it makes, before the retained
 * panels update for it. Updated in the same task, the panels for a newly selected layer kept a
 * large document's canvas from showing the press for 20 ms or more. Their scopes pause until the
 * canvas's next frame is shown; what changed meanwhile then updates them, one frame later.
 */
export function drawPanelsAfterNextFrame(): void {
  if (waiting || typeof requestAnimationFrame !== 'function') return
  const paused: PanelScope[] = []
  for (const entry of panelScopes) {
    if (!entry.active.value || !entry.scope.active) continue
    entry.scope.pause()
    paused.push(entry)
  }
  waiting = paused
  pressShowing.value = true
  requestAnimationFrame(() => {
    // A message posted from a frame callback is handled once the frame is shown.
    const channel = new MessageChannel()
    channel.port1.onmessage = () => {
      channel.port1.close()
      const resumed = waiting ?? []
      waiting = null
      pressShowing.value = false
      // A panel put away meanwhile stays paused, as its deactivation left it.
      for (const entry of resumed) {
        if (entry.active.value && entry.scope.active) entry.scope.resume()
      }
    }
    channel.port2.postMessage(null)
  })
}

/**
 * Forevector: `source`, except that while the canvas shows a press first it keeps the value it
 * had, as the panels it chooses between do; it takes the new value once the frame is shown.
 */
export function afterCanvasFrame<T>(source: Readonly<Ref<T>>): Readonly<Ref<T>> {
  const shown = shallowRef(source.value)
  watch([source, pressShowing], ([value, showing]) => {
    if (!showing) shown.value = value
  })
  return shown
}
