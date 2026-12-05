import { describe, expect, test } from 'bun:test'

import {
  BAKE_IDLE_MS,
  BAKE_MAX_WAIT_MS,
  type BakeClock,
  createBakeSchedule
} from '@/app/forevector/rooms/bake-schedule'

const SECOND = 1_000
const MINUTE = 60 * SECOND

/** Lets settled promises run their handlers. */
const drain = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve)
  })

/** A clock whose time moves only when `advance` says, running the timers due on the way. */
function fakeClock(random = 0.5) {
  let time = 0
  let next = 1
  const timers = new Map<number, { at: number; run: () => void }>()
  const clock: BakeClock = {
    now: () => time,
    setTimeout: (run, ms) => {
      const id = next++
      timers.set(id, { at: time + ms, run })
      return id
    },
    clearTimeout: (id) => {
      timers.delete(id as number)
    },
    random: () => random
  }
  async function advance(ms: number) {
    const end = time + ms
    for (;;) {
      await drain()
      const due = [...timers].filter(([, timer]) => timer.at <= end)
      const first = due.sort((a, b) => a[1].at - b[1].at)[0]
      if (!first) break
      timers.delete(first[0])
      time = first[1].at
      first[1].run()
    }
    time = end
    await drain()
  }
  return { clock, advance, now: () => time, timers: () => timers.size }
}

/** A saver's schedule over `bake`, which records when it ran. */
function saver(
  bake: (attempt: number) => Promise<boolean>,
  options: { random?: number; offline?: () => boolean; unsaved?: () => boolean } = {}
) {
  const fake = fakeClock(options.random)
  const attempts: number[] = []
  const reported: unknown[] = []
  const schedule = createBakeSchedule({
    bake: () => {
      attempts.push(fake.now())
      return bake(attempts.length)
    },
    isSaver: () => true,
    unsaved: options.unsaved ?? (() => true),
    offline: options.offline ?? (() => false),
    report: (error) => reported.push(error),
    clock: fake.clock
  })
  return { ...fake, schedule, attempts, reported }
}

describe('a protocol 2 room saver’s bakes', () => {
  test.each([0, 0.5, 0.999])(
    'a bake that keeps failing is tried a bounded number of times (jitter %p)',
    async (random) => {
      const room = saver(() => Promise.resolve(false), { random })
      room.schedule.schedule()
      await room.advance(10 * MINUTE)

      expect(room.attempts.length).toBeGreaterThanOrEqual(8)
      expect(room.attempts.length).toBeLessThanOrEqual(20)
      const gaps = room.attempts.slice(1).map((at, index) => at - room.attempts[index])
      expect(gaps.reduce((least, gap) => Math.min(least, gap), Infinity)).toBeGreaterThanOrEqual(
        BAKE_IDLE_MS
      )
      // The wait grows to about a minute and stays there.
      expect(gaps.at(-1)).toBeGreaterThanOrEqual(48 * SECOND)
      expect(gaps.at(-1)).toBeLessThanOrEqual(72 * SECOND)
    }
  )

  test('edits that keep coming never make failed bakes run back to back', async () => {
    const room = saver(() => Promise.resolve(false))
    for (let second = 0; second < 10 * 60; second++) {
      room.schedule.schedule()
      await room.advance(SECOND)
    }

    // One bake per maximum wait, as the edits never let the room be still.
    expect(room.attempts[0]).toBe(BAKE_MAX_WAIT_MS)
    expect(room.attempts.length).toBeLessThanOrEqual(10)
  })

  test('a rejected bake is reported and waited for like a failed one', async () => {
    const room = saver(() => Promise.reject(new Error('storage refused')))
    room.schedule.schedule()
    await room.advance(2 * MINUTE)

    expect(room.reported.length).toBe(room.attempts.length)
    expect(room.attempts.length).toBeLessThanOrEqual(7)
  })

  test('the waits start over once a bake succeeds', async () => {
    let unsaved = true
    const room = saver(
      (attempt) => {
        if (attempt <= 4) return Promise.resolve(false)
        unsaved = false
        return Promise.resolve(true)
      },
      { unsaved: () => unsaved }
    )
    room.schedule.schedule()
    await room.advance(5 * MINUTE)
    expect(room.attempts.length).toBe(5)
    expect(room.timers()).toBe(0)

    // A new edit bakes once the room has been still, not after the last failure's wait.
    unsaved = true
    room.schedule.schedule()
    await room.advance(BAKE_IDLE_MS - 1)
    expect(room.attempts.length).toBe(5)
    await room.advance(1)
    expect(room.attempts.length).toBe(6)
  })

  test('a bake that failed offline waits for the connection, not a timer', async () => {
    let offline = true
    let unsaved = true
    const room = saver(
      () => {
        if (offline) return Promise.resolve(false)
        unsaved = false
        return Promise.resolve(true)
      },
      { offline: () => offline, unsaved: () => unsaved }
    )
    room.schedule.schedule()
    await room.advance(BAKE_IDLE_MS)
    expect(room.attempts.length).toBe(1)

    await room.advance(30 * MINUTE)
    expect(room.attempts.length).toBe(1)
    expect(room.timers()).toBe(0)

    offline = false
    room.schedule.online()
    await room.advance(0)
    expect(room.attempts.length).toBe(2)
    await room.advance(10 * MINUTE)
    expect(room.attempts.length).toBe(2)
  })

  test('another tab’s request bakes at once, joining a bake that runs', async () => {
    let finish: (baked: boolean) => void = () => undefined
    const room = saver(
      () =>
        new Promise<boolean>((resolve) => {
          finish = resolve
        })
    )
    const first = room.schedule.upload()
    const second = room.schedule.upload()
    expect(room.attempts.length).toBe(1)
    finish(true)
    expect(await first).toBe(true)
    expect(await second).toBe(true)
  })

  test('nothing is baked once the schedule stops', async () => {
    const room = saver(() => Promise.resolve(false))
    room.schedule.schedule()
    room.schedule.stop()
    await room.advance(10 * MINUTE)
    expect(room.attempts).toEqual([])
  })
})
