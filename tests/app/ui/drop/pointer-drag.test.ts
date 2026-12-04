// The desktop app's web view never delivers an HTML5 `dragover` or `drop` (Tauri's native drag
// handler claims every drag before WebKit sees it), so moves are pointer-driven. These pin the two
// decisions that drive one, as Aura's own tests do (aura-shell
// `components/ui/use-pointer-drag.test.ts`): when a press turns into a drag, and which target a
// release lands on.
import { describe, expect, test } from 'bun:test'

import { noop } from 'es-toolkit'

import {
  DRAG_THRESHOLD,
  dropNodeFrom,
  dropTarget,
  dropTargetFrom,
  isDragMove,
  usePointerDrag,
  usePointerDragState,
  type DropNode
} from '@/components/ui/drop/usePointerDrag'

/** An element chain, innermost first: `[child, parent, …]`. */
function chain(...data: (Record<string, string> | undefined)[]): DropNode {
  let parent: DropNode | null = null
  for (const dataset of data.toReversed()) parent = { dataset, parentElement: parent }
  if (!parent) throw new Error('An empty chain')
  return parent
}

describe('a press becomes a drag', () => {
  test('only once it has travelled the threshold', () => {
    const start = { x: 10, y: 10 }
    expect(isDragMove(start, { x: 10, y: 10 })).toBe(false)
    expect(isDragMove(start, { x: 12, y: 11 })).toBe(false)
    expect(isDragMove(start, { x: 10 + DRAG_THRESHOLD, y: 10 })).toBe(true)
    expect(isDragMove(start, { x: 7, y: 6 })).toBe(true)
  })

  test("so a click's small wobble is still a click", () => {
    expect(DRAG_THRESHOLD).toBeGreaterThan(2)
  })
})

describe('the target a release lands on', () => {
  test('is the nearest marked ancestor of the element under the pointer', () => {
    const node = chain(undefined, { pointerDropScope: 'a', pointerDrop: '2' }, undefined)
    expect(dropTargetFrom(node, 'a')).toBe('2')
  })

  test('is the target itself when the pointer is right on it', () => {
    expect(dropTargetFrom(chain({ pointerDropScope: 'a', pointerDrop: '0' }), 'a')).toBe('0')
  })

  test('belongs to this drag, never to another list on the page', () => {
    const node = chain(
      { pointerDropScope: 'b', pointerDrop: '1' },
      { pointerDropScope: 'a', pointerDrop: '4' }
    )
    expect(dropTargetFrom(node, 'a')).toBe('4')
    expect(dropTargetFrom(chain({ pointerDropScope: 'b', pointerDrop: '1' }), 'a')).toBeUndefined()
  })

  test('is nothing over empty space, so the drop is cancelled', () => {
    expect(dropTargetFrom(chain(undefined, undefined), 'a')).toBeUndefined()
    expect(dropTargetFrom(null, 'a')).toBeUndefined()
  })

  test('hands back the target element itself, so a drop can tell which half it hit', () => {
    const node = chain(undefined, { pointerDropScope: 'a', pointerDrop: '2' })
    expect(dropNodeFrom(node, 'a')).toBe(node.parentElement ?? undefined)
  })

  test('can sit in another component, marked with the drag’s shared scope', () => {
    const marks = dropTarget('tabs', 'pane-2')
    const node = chain({
      pointerDropScope: marks['data-pointer-drop-scope'],
      pointerDrop: marks['data-pointer-drop']
    })
    expect(dropTargetFrom(node, 'tabs')).toBe('pane-2')
  })
})

describe('a list’s drag', () => {
  test('marks its targets in a scope of its own', () => {
    const one = usePointerDrag<string>(noop)
    const two = usePointerDrag<string>(noop)
    expect(one.target('done')['data-pointer-drop-scope']).not.toBe(
      two.target('done')['data-pointer-drop-scope']
    )
  })

  test('carries nothing and is over nothing until a press becomes a drag', () => {
    const drag = usePointerDrag<string>(noop, { scope: 'board' })
    const state = usePointerDragState<string>('board')
    expect([drag.dragged.value, drag.over.value]).toEqual([undefined, undefined])
    expect([state.dragged.value, state.over.value]).toEqual([undefined, undefined])
  })
})
