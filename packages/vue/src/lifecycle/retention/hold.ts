import { getCurrentInstance, type ComponentInternalInstance, type Ref } from 'vue'

/**
 * Components that draw while their panel is put away, with all they hold: a popup closes then, and
 * its menu's parts take their portal down.
 */
const drawsWhileAway = new WeakSet<ComponentInternalInstance>()

function heldByPopup(instance: ComponentInternalInstance): boolean {
  for (let owner: ComponentInternalInstance | null = instance; owner; owner = owner.parent) {
    if (drawsWhileAway.has(owner)) return true
  }
  return false
}

/** Lets the current component, and what it holds, draw while its panel is being put away. */
export function keepDrawingWhileAway(): void {
  const instance = getCurrentInstance()
  if (instance) drawsWhileAway.add(instance)
}

export interface HeldDrawing {
  /** The panel's hooks for being put away have run: drawing again closes what it left open. */
  putAway(): void
  /** The panel is back: drawing is held again the next time it is put away. */
  broughtBack(): void
}

type RenderFunction = (this: unknown, ...args: unknown[]) => unknown

/**
 * Forevector: while a retained panel is being put away, its components keep what they last drew.
 * The change that puts it away, such as a selection emptied, reaches its sections in the same
 * flush, and drawing them for it took their fields and menus down only to build them again for the
 * next selection. Once the panel's deactivation hooks have run, drawing resumes, so popups close.
 * A component that kept its drawing read only whether its panel is shown, so it draws again as
 * the panel comes back.
 */
export function holdDrawingWhileAway(active: Readonly<Ref<boolean>>): HeldDrawing | null {
  const instance = getCurrentInstance()
  const render: unknown = instance ? Reflect.get(instance, 'render') : null
  // KeepAlive puts the panel away by drawing, so it is never held. A component's popups were
  // set up before it is created, as its owners were.
  if (
    !instance ||
    typeof render !== 'function' ||
    Reflect.get(instance.type, '__isKeepAlive') ||
    heldByPopup(instance)
  ) {
    return null
  }
  let away = false
  let drawn: unknown
  const held: RenderFunction = function (this: unknown, ...args: unknown[]) {
    if (!active.value && !away && drawn !== undefined) return drawn
    drawn = Reflect.apply(render, this, args)
    return drawn
  }
  // A template compiled at runtime reads through a proxy that this flag asks for.
  Reflect.set(held, '_rc', Reflect.get(render, '_rc'))
  Reflect.set(instance, 'render', held)
  return {
    putAway() {
      away = true
    },
    broughtBack() {
      away = false
    }
  }
}
