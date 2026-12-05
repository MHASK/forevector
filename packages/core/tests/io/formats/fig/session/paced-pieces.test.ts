import { afterEach, beforeEach, expect, type Mock, spyOn, test } from 'bun:test'

import { pacedMessages } from '#core/kiwi/fig/population/paced'

let frames: Array<() => void> = []
let clock = 0
const host = globalThis as { requestAnimationFrame?: unknown }
let now: Mock<() => number>

beforeEach(() => {
  frames = []
  clock = 0
  now = spyOn(performance, 'now').mockImplementation(() => clock)
  host.requestAnimationFrame = (callback: () => void) => frames.push(callback)
})

afterEach(() => {
  now.mockRestore()
  delete host.requestAnimationFrame
})

/** Messages whose data counts how often it is read, as reading it copies it in. */
function messages(count: number) {
  const reads = Array.from({ length: count }, () => 0)
  const events = reads.map(
    (_, index) =>
      ({
        get data() {
          reads[index]++
          return index
        }
      }) as MessageEvent<number>
  )
  return { reads, events }
}

function waitMs(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

/** Draws a frame, then lets the work queued after it run. */
async function drawFrame() {
  const callbacks = frames
  frames = []
  for (const callback of callbacks) callback()
  await waitMs(1)
}

test('pieces that come once a frame has spent its time wait, unread, until it draws', async () => {
  const taken: number[] = []
  const deliver = pacedMessages<number>((piece) => {
    taken.push(piece)
    clock += 5
  })
  const { reads, events } = messages(4)
  for (const event of events) deliver(event)
  expect(taken).toEqual([0, 1])
  expect(reads).toEqual([1, 1, 0, 0])
  await drawFrame()
  expect(taken).toEqual([0, 1, 2, 3])
  expect(reads).toEqual([1, 1, 1, 1])
})

test('a page that draws no frame, as a hidden one, takes its pieces as they come', async () => {
  const taken: number[] = []
  const deliver = pacedMessages<number>((piece) => {
    taken.push(piece)
    clock += 5
  })
  const { events } = messages(6)
  for (const event of events.slice(0, 4)) deliver(event)
  expect(taken).toEqual([0, 1])
  // No frame comes: once the wait for one runs out, the rest go at once, and so do later ones.
  await waitMs(120)
  expect(taken).toEqual([0, 1, 2, 3])
  for (const event of events.slice(4)) deliver(event)
  expect(taken).toEqual([0, 1, 2, 3, 4, 5])
})
