import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { framePace } from '#collab/room/pace'

/** The browser globals a frame pace reads, which the fake page stands in for. */
interface PageGlobals {
  requestAnimationFrame?: unknown
  document?: unknown
  setTimeout?: unknown
}

/** A page whose frames, tasks and clock the test runs. */
function fakePage() {
  const frames: FrameRequestCallback[] = []
  const tasks: (() => void)[] = []
  const listeners: (() => void)[] = []
  const page = {
    now: 0,
    hidden: false,
    frames,
    tasks,
    frame() {
      const due = frames.splice(0)
      for (const callback of due) callback(page.now)
      return due.length
    },
    task() {
      const due = tasks.splice(0)
      for (const run of due) run()
      return due.length
    },
    hide() {
      page.hidden = true
      for (const listener of listeners) listener()
    }
  }
  const globals: PageGlobals = globalThis
  const saved = {
    requestAnimationFrame: globals.requestAnimationFrame,
    document: globals.document,
    setTimeout: globals.setTimeout,
    now: performance.now.bind(performance)
  }
  globals.requestAnimationFrame = (callback: FrameRequestCallback) => frames.push(callback)
  globals.document = {
    get hidden() {
      return page.hidden
    },
    addEventListener: (_type: string, listener: () => void) => listeners.push(listener)
  }
  globals.setTimeout = (run: () => void) => tasks.push(run)
  performance.now = () => page.now
  const restore = () => {
    globals.requestAnimationFrame = saved.requestAnimationFrame
    globals.document = saved.document
    globals.setTimeout = saved.setTimeout
    performance.now = saved.now
  }
  return { page, restore }
}

describe('a frame pace', () => {
  let fake: ReturnType<typeof fakePage>
  beforeEach(() => {
    fake = fakePage()
  })
  afterEach(() => fake.restore())

  test('runs the turns of a frame in one callback, in order, until the share is used', () => {
    const { page } = fake
    const pace = framePace(4)
    const ran: string[] = []
    pace.schedule(() => {
      ran.push('a')
      page.now += 3
      pace.schedule(() => ran.push('d'))
    })
    pace.schedule(() => {
      ran.push('b')
      page.now += 2
    })
    pace.schedule(() => ran.push('c'))
    expect(page.frames).toHaveLength(1)

    page.frame()
    expect(ran).toEqual(['a', 'b'])
    expect(pace.shouldYield()).toBe(true)
    expect(page.frames).toHaveLength(1)

    page.frame()
    expect(ran).toEqual(['a', 'b', 'c', 'd'])
    expect(page.frames).toHaveLength(0)
  })

  test('a turn scheduled during a frame runs in it while the share lasts', () => {
    const { page } = fake
    const pace = framePace(4)
    const ran: string[] = []
    pace.schedule(() => {
      ran.push('a')
      page.now += 1
      pace.schedule(() => ran.push('b'))
    })
    page.frame()
    expect(ran).toEqual(['a', 'b'])
    expect(page.frames).toHaveLength(0)
  })

  test('a turn sees the share used by the turns before it in the frame', () => {
    const { page } = fake
    const pace = framePace(4)
    const seen: boolean[] = []
    pace.schedule(() => {
      page.now += 3
      seen.push(pace.shouldYield())
    })
    pace.schedule(() => {
      page.now += 1
      seen.push(pace.shouldYield())
    })
    page.frame()
    expect(seen).toEqual([false, true])
  })

  test('a hidden page runs its turns in the next task, all of them', () => {
    const { page } = fake
    const pace = framePace(4)
    const ran: number[] = []
    pace.schedule(() => {
      ran.push(1)
      page.now += 10
    })
    page.hide()
    pace.schedule(() => ran.push(2))
    expect(page.task()).toBeGreaterThan(0)
    expect(ran).toEqual([1, 2])
  })
})
