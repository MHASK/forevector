import 'fake-indexeddb/auto'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'

import type { PresenceCursor } from '@open-pencil/core/canvas'

import { createEditorStore } from '@/app/editor/session/create'
import { showCursors, type CursorTarget } from '@/app/forevector/presence/cursors'
import { updateAnimationPreference } from '@/app/settings/preferences/store'

/*
 * The cursors' motion end to end, with frames as a browser gives them: moving, a person's pointer
 * leans and its label trails; stopped, both come back and the frames stop; with reduced motion
 * none of it happens and the cursor is simply where its owner is.
 */

const BLUE = { r: 0.2, g: 0.37, b: 0.87, a: 1 }
let frames = 0
const original = globalThis.requestAnimationFrame
const originalCancel = globalThis.cancelAnimationFrame

let nextFrame = 0
const pending = new Map<number, ReturnType<typeof setTimeout>>()

beforeAll(() => {
  globalThis.requestAnimationFrame = (callback) => {
    frames++
    const id = ++nextFrame
    pending.set(
      id,
      setTimeout(() => {
        pending.delete(id)
        callback(performance.now())
      }, 16)
    )
    return id
  }
  globalThis.cancelAnimationFrame = (id) => {
    clearTimeout(pending.get(id))
    pending.delete(id)
  }
})

afterAll(() => {
  globalThis.requestAnimationFrame = original
  globalThis.cancelAnimationFrame = originalCancel
})

const stores: ReturnType<typeof createEditorStore>[] = []
afterEach(() => {
  for (const store of stores.splice(0)) store.dispose()
  updateAnimationPreference('system')
})

function ada(x: number, y = 0): CursorTarget {
  return { id: 'ada', kind: 'person', name: 'Ada', color: BLUE, x, y }
}

function drawn(store: ReturnType<typeof createEditorStore>): PresenceCursor | undefined {
  return store.state.presenceCursors.find((cursor) => cursor.id === 'ada')
}

/** Moves Ada right in 20 updates a second, as a peer's arrive, sampling what is drawn. */
async function drag(store: ReturnType<typeof createEditorStore>, from: number, to: number) {
  const seen: PresenceCursor[] = []
  for (let step = 1; step <= 6; step++) {
    showCursors(store, [ada(from + ((to - from) * step) / 6)])
    await Bun.sleep(50)
    const cursor = drawn(store)
    if (cursor) seen.push(cursor)
  }
  return seen
}

describe('cursor motion', () => {
  test('moving, it leans and its label trails; stopped, it rests upright and stops asking for frames', async () => {
    const store = createEditorStore()
    stores.push(store)
    showCursors(store, [ada(0)])
    await Bun.sleep(300)
    const seen = await drag(store, 0, 600)
    expect(seen.some((cursor) => (cursor.tilt ?? 0) > 2)).toBe(true)
    expect(seen.some((cursor) => (cursor.trail?.x ?? 0) < -1)).toBe(true)
    await Bun.sleep(1200)
    const rested = drawn(store)
    expect(rested?.x).toBe(600)
    expect(rested?.tilt).toBeUndefined()
    expect(rested?.trail).toBeUndefined()
    const before = frames
    await Bun.sleep(200)
    expect(frames).toBe(before)
  })

  test('with reduced motion it neither leans nor trails, and is where its owner is', async () => {
    updateAnimationPreference('off')
    const store = createEditorStore()
    stores.push(store)
    showCursors(store, [ada(0)])
    const seen = await drag(store, 0, 600)
    for (const cursor of seen) {
      expect(cursor.tilt).toBeUndefined()
      expect(cursor.trail).toBeUndefined()
    }
    expect(seen.map((cursor) => cursor.x)).toEqual([100, 200, 300, 400, 500, 600])
  })
})
