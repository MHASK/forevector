import { afterEach, beforeEach, expect, test } from 'bun:test'

import { defineComponent, h, KeepAlive, nextTick, ref, shallowRef } from 'vue'

import { createTestRenderer, hostNode } from '@open-pencil/test-support/vue/renderer'

import { afterCanvasFrame, drawPanelsAfterNextFrame } from '#vue/lifecycle/retention/canvas-first'
import { provideRetainedActivity } from '#vue/lifecycle/retention/context'
import { createRetainedScopePlugin } from '#vue/lifecycle/retention/plugin'

/** Frame callbacks waiting for the next frame, which a test runs. */
let frames: FrameRequestCallback[] = []
const original = globalThis.requestAnimationFrame

beforeEach(() => {
  frames = []
  globalThis.requestAnimationFrame = (callback) => frames.push(callback)
})

afterEach(() => {
  globalThis.requestAnimationFrame = original
})

/** Runs the frame, then waits for the task after it, where the panels draw. */
async function showFrame() {
  const due = frames
  frames = []
  for (const callback of due) callback(0)
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0)
  })
  await nextTick()
}

test('a retained panel draws a press after the canvas shows it, one frame later', async () => {
  const selected = ref('first')
  const drawn: string[] = []
  const Section = defineComponent({
    setup() {
      return () => {
        drawn.push(selected.value)
        return h('span', selected.value)
      }
    }
  })
  const root = hostNode()
  const app = createTestRenderer()
    .createApp({
      setup() {
        provideRetainedActivity(ref(true))
        return () => h(KeepAlive, { max: 1 }, { default: () => h(Section) })
      }
    })
    .use(createRetainedScopePlugin())
  app.mount(root)
  try {
    expect(drawn).toEqual(['first'])
    drawPanelsAfterNextFrame()
    selected.value = 'second'
    await nextTick()
    expect(drawn).toEqual(['first'])
    await showFrame()
    expect(drawn).toEqual(['first', 'second'])
    // Without a press, it draws in the same task again.
    selected.value = 'third'
    await nextTick()
    expect(drawn).toEqual(['first', 'second', 'third'])
  } finally {
    app.unmount()
  }
})

test('a value the panel chooses by keeps its old value until the canvas shows the press', async () => {
  const source = shallowRef(1)
  const shown = afterCanvasFrame(source)
  drawPanelsAfterNextFrame()
  source.value = 2
  await nextTick()
  expect(shown.value).toBe(1)
  await showFrame()
  expect(shown.value).toBe(2)
  source.value = 3
  await nextTick()
  expect(shown.value).toBe(3)
})
