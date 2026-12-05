import { describe, expect, test } from 'bun:test'

import { createDeferred } from '@onnich/std/async'
import { DAY_MS, HOUR_MS } from '@onnich/std/timing'

import {
  BACKGROUND_CHECK_SPACING_MS,
  createUpdateFlow,
  type FoundRelease,
  type UpdateFlowBackend
} from '@/app/forevector/update-flow/flow'
import type { DownloadProgress } from '@/app/shell/updater/progress'

const NOTES = 'Dragging stays fast on large files.\n\n### Fixed\n\n- Resizing is faster.\n'

/** A release whose downloads the test finishes by hand. */
function fakeRelease(version = '0.18.0-beta.5', options: { failInstall?: string } = {}) {
  const calls: string[] = []
  const downloads: Array<{
    report: (progress: DownloadProgress) => void
    finish: () => void
    fail: (error: Error) => void
  }> = []
  const release: FoundRelease = {
    version,
    notes: NOTES,
    download(onProgress) {
      calls.push('download')
      const done = createDeferred<undefined>()
      downloads.push({
        report: onProgress,
        finish: () => done.resolve(undefined),
        fail: done.reject
      })
      return done.promise
    },
    async install() {
      calls.push('install')
      if (options.failInstall) throw new Error(options.failInstall)
    },
    async close() {
      calls.push('close')
    }
  }
  return { release, calls, downloads }
}

function memoryStorage() {
  const items = new Map<string, string>()
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value)
    }
  }
}

/** A backend whose checks answer from `answers`, in turn, on a clock the test moves. */
function fakeBackend(options: { approve?: boolean } = {}) {
  const calls: string[] = []
  const checks: Array<ReturnType<typeof createDeferred<FoundRelease | null>>> = []
  const clock = { now: 1_000_000 }
  const backend: UpdateFlowBackend = {
    check() {
      calls.push('check')
      const answer = createDeferred<FoundRelease | null>()
      checks.push(answer)
      return answer.promise
    },
    async confirmRestart() {
      calls.push('confirmRestart')
      return options.approve ?? true
    },
    async relaunch() {
      calls.push('relaunch')
    },
    storage: memoryStorage(),
    now: () => clock.now
  }
  return { backend, calls, checks, clock }
}

/** Lets every promise the flow is waiting on settle. */
async function settle() {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

describe('Check for Updates… with nothing new', () => {
  test('says it is checking, then that the app is up to date', async () => {
    const { backend, checks } = fakeBackend()
    const flow = createUpdateFlow(backend)

    const done = flow.manualCheck()
    expect(flow.check.value).toEqual({ face: 'checking' })
    checks[0].resolve(null)
    await done

    expect(flow.check.value).toEqual({ face: 'up-to-date' })
    expect(flow.update.value).toBeNull()
  })

  test('says why it could not check, and checks again when asked again', async () => {
    const { backend, checks, calls } = fakeBackend()
    const flow = createUpdateFlow(backend)

    const first = flow.manualCheck()
    checks[0].reject(new Error('error sending request for url'))
    await first
    expect(flow.check.value).toEqual({ face: 'failed', error: 'error sending request for url' })

    const second = flow.manualCheck()
    expect(flow.check.value).toEqual({ face: 'checking' })
    checks[1].resolve(null)
    await second
    expect(flow.check.value).toEqual({ face: 'up-to-date' })
    expect(calls.filter((call) => call === 'check')).toHaveLength(2)
  })

  test('keeps "checking" on screen until the answer, which then closes on its own', async () => {
    const { backend, checks } = fakeBackend()
    const flow = createUpdateFlow(backend)

    const done = flow.manualCheck()
    flow.dismissCheck()
    expect(flow.check.value).toEqual({ face: 'checking' })
    checks[0].resolve(null)
    await done
    flow.dismissCheck()
    expect(flow.check.value).toBeNull()
  })
})

describe('a second click while checking', () => {
  test('shares the check in flight: one request, one answer', async () => {
    const { backend, checks, calls } = fakeBackend()
    const flow = createUpdateFlow(backend)

    const first = flow.manualCheck()
    const second = flow.manualCheck()
    expect(flow.check.value).toEqual({ face: 'checking' })
    checks[0].resolve(null)
    await Promise.all([first, second])

    expect(calls.filter((call) => call === 'check')).toHaveLength(1)
    expect(flow.check.value).toEqual({ face: 'up-to-date' })
  })

  test('downloads a release once, however many clicks found it', async () => {
    const { backend, checks } = fakeBackend()
    const { release, calls } = fakeRelease()
    const flow = createUpdateFlow(backend)

    const first = flow.manualCheck()
    const second = flow.manualCheck()
    checks[0].resolve(release)
    await Promise.all([first, second])

    expect(calls).toEqual(['download'])
    expect(flow.check.value).toBeNull()
    expect(flow.update.value?.face).toBe('downloading')
  })

  test('joins the launch check in flight and reports its failure', async () => {
    const { backend, checks, calls } = fakeBackend()
    const flow = createUpdateFlow(backend)

    const background = flow.backgroundCheck()
    const manual = flow.manualCheck()
    checks[0].reject(new Error('offline'))
    await Promise.all([background, manual])

    expect(calls.filter((call) => call === 'check')).toHaveLength(1)
    expect(flow.check.value).toEqual({ face: 'failed', error: 'offline' })
  })
})

describe('the checks nobody asked for', () => {
  test('say nothing when there is nothing new or the feed cannot be reached', async () => {
    const { backend, checks, clock } = fakeBackend()
    const flow = createUpdateFlow(backend)

    const first = flow.backgroundCheck()
    checks[0].resolve(null)
    await first
    clock.now += BACKGROUND_CHECK_SPACING_MS
    const second = flow.backgroundCheck()
    checks[1].reject(new Error('offline'))
    await second

    expect(flow.check.value).toBeNull()
    expect(flow.update.value).toBeNull()
    expect(flow.problem.value).toBeNull()
  })

  test('download a release they find and show it, as a click would', async () => {
    const { backend, checks } = fakeBackend()
    const { release, downloads } = fakeRelease()
    const flow = createUpdateFlow(backend)

    const done = flow.backgroundCheck()
    checks[0].resolve(release)
    await done
    expect(flow.check.value).toBeNull()
    expect(flow.update.value).toEqual({
      face: 'downloading',
      version: '0.18.0-beta.5',
      progress: { downloaded: 0 }
    })

    downloads[0].report({ downloaded: 2_000_000, total: 40_000_000 })
    expect(flow.update.value).toEqual({
      face: 'downloading',
      version: '0.18.0-beta.5',
      progress: { downloaded: 2_000_000, total: 40_000_000 }
    })
    downloads[0].finish()
    await settle()
    expect(flow.update.value).toEqual({
      face: 'ready',
      version: '0.18.0-beta.5',
      notes: NOTES,
      restarting: false
    })
  })

  test('ask the feed at most every six hours after the launch check', async () => {
    const { backend, checks, calls, clock } = fakeBackend()
    const flow = createUpdateFlow(backend)

    const launch = flow.backgroundCheck()
    checks[0].resolve(null)
    await launch
    clock.now += HOUR_MS
    await flow.backgroundCheck()
    expect(calls.filter((call) => call === 'check')).toHaveLength(1)

    clock.now += BACKGROUND_CHECK_SPACING_MS
    const later = flow.backgroundCheck()
    checks[1].resolve(null)
    await later
    expect(calls.filter((call) => call === 'check')).toHaveLength(2)
  })

  test('always ask at launch, even when the last launch asked a moment ago', async () => {
    const { backend, checks, calls } = fakeBackend()
    const earlier = createUpdateFlow(backend)
    const before = earlier.backgroundCheck()
    checks[0].resolve(null)
    await before

    const relaunched = createUpdateFlow(backend)
    const launch = relaunched.backgroundCheck()
    checks[1].resolve(null)
    await launch

    expect(calls.filter((call) => call === 'check')).toHaveLength(2)
  })

  test('let a click always ask', async () => {
    const { backend, checks, calls } = fakeBackend()
    const flow = createUpdateFlow(backend)

    const launch = flow.backgroundCheck()
    checks[0].resolve(null)
    await launch
    const click = flow.manualCheck()
    checks[1].resolve(null)
    await click

    expect(calls.filter((call) => call === 'check')).toHaveLength(2)
  })
})

describe('a release already downloaded in the background', () => {
  async function readyFlow() {
    const fake = fakeBackend()
    const first = fakeRelease()
    const flow = createUpdateFlow(fake.backend)
    const launch = flow.backgroundCheck()
    fake.checks[0].resolve(first.release)
    await launch
    first.downloads[0].finish()
    await settle()
    return { ...fake, flow, first }
  }

  test('shows Ready at once on Check for Updates…, without downloading again', async () => {
    const { flow, checks, first } = await readyFlow()
    flow.later()
    expect(flow.update.value).toBeNull()

    const again = fakeRelease()
    const click = flow.manualCheck()
    checks[1].resolve(again.release)
    await click

    expect(flow.check.value).toBeNull()
    expect(flow.update.value?.face).toBe('ready')
    expect(first.calls).toEqual(['download'])
    expect(again.calls).toEqual(['close'])
  })

  test('stays quiet for a day after Later, then shows again', async () => {
    const { flow, checks, clock } = await readyFlow()
    flow.later()

    clock.now += BACKGROUND_CHECK_SPACING_MS
    const quiet = flow.backgroundCheck()
    checks[1].resolve(fakeRelease().release)
    await quiet
    expect(flow.update.value).toBeNull()

    clock.now += DAY_MS
    const back = flow.backgroundCheck()
    checks[2].resolve(fakeRelease().release)
    await back
    expect(flow.update.value?.face).toBe('ready')
  })

  test('never quiets a newer release', async () => {
    const { flow, checks, clock } = await readyFlow()
    flow.later()

    clock.now += BACKGROUND_CHECK_SPACING_MS
    const newer = fakeRelease('0.18.0-beta.6')
    const check = flow.backgroundCheck()
    checks[1].resolve(newer.release)
    await check

    expect(newer.calls).toEqual(['download'])
    expect(flow.update.value).toMatchObject({ face: 'downloading', version: '0.18.0-beta.6' })
  })
})

describe('a download under way', () => {
  test('keeps going when hidden, and a click brings it back without a second download', async () => {
    const { backend, checks } = fakeBackend()
    const { release, calls, downloads } = fakeRelease()
    const flow = createUpdateFlow(backend)

    const launch = flow.backgroundCheck()
    checks[0].resolve(release)
    await launch
    flow.hide()
    expect(flow.update.value).toBeNull()

    downloads[0].report({ downloaded: 1_000_000, total: 40_000_000 })
    expect(flow.update.value).toBeNull()

    const click = flow.manualCheck()
    checks[1].resolve(release)
    await click
    expect(flow.update.value).toMatchObject({
      face: 'downloading',
      progress: { downloaded: 1_000_000, total: 40_000_000 }
    })
    expect(calls).toEqual(['download'])

    flow.hide()
    downloads[0].finish()
    await settle()
    expect(flow.update.value?.face).toBe('ready')
  })

  test('redraws only when the progress line would change', async () => {
    const { backend, checks } = fakeBackend()
    const { release, downloads } = fakeRelease()
    const flow = createUpdateFlow(backend)
    const done = flow.manualCheck()
    checks[0].resolve(release)
    await done

    downloads[0].report({ downloaded: 10_000_000, total: 40_000_000 })
    const shown = flow.update.value
    downloads[0].report({ downloaded: 10_000_010, total: 40_000_000 })
    expect(flow.update.value).toBe(shown)
  })

  test('that fails says so, and Retry downloads it again', async () => {
    const { backend, checks } = fakeBackend()
    const { release, calls, downloads } = fakeRelease()
    const flow = createUpdateFlow(backend)

    const done = flow.manualCheck()
    checks[0].resolve(release)
    await done
    downloads[0].fail(new Error('connection reset'))
    await settle()
    expect(flow.update.value).toEqual({
      face: 'failed',
      version: '0.18.0-beta.5',
      error: 'connection reset'
    })

    const retry = flow.retry()
    expect(flow.update.value?.face).toBe('downloading')
    downloads[1].finish()
    await retry
    expect(flow.update.value?.face).toBe('ready')
    expect(calls).toEqual(['download', 'download'])
  })

  test('that fails is let go when its toast is closed', async () => {
    const { backend, checks } = fakeBackend()
    const { release, calls, downloads } = fakeRelease()
    const flow = createUpdateFlow(backend)

    const done = flow.manualCheck()
    checks[0].resolve(release)
    await done
    downloads[0].fail(new Error('connection reset'))
    await settle()
    flow.dismissFailure()

    expect(flow.update.value).toBeNull()
    expect(calls).toEqual(['download', 'close'])
  })
})

describe('Restart', () => {
  async function ready(options: { approve?: boolean; failInstall?: string } = {}) {
    const fake = fakeBackend({ approve: options.approve })
    const found = fakeRelease('0.18.0-beta.5', { failInstall: options.failInstall })
    const flow = createUpdateFlow(fake.backend)
    const done = flow.manualCheck()
    fake.checks[0].resolve(found.release)
    await done
    found.downloads[0].finish()
    await settle()
    return { ...fake, flow, found }
  }

  test('asks the open documents first, then installs and relaunches', async () => {
    const { flow, calls, found } = await ready()

    await flow.restart()

    expect(calls).toEqual(['check', 'confirmRestart', 'relaunch'])
    expect(found.calls).toEqual(['download', 'install'])
  })

  test('installs nothing when the documents stay open', async () => {
    const { flow, calls, found } = await ready({ approve: false })

    await flow.restart()

    expect(calls).toEqual(['check', 'confirmRestart'])
    expect(found.calls).toEqual(['download'])
    expect(flow.update.value).toMatchObject({ face: 'ready', restarting: false })
  })

  test('says why it could not restart and keeps Ready on offer', async () => {
    const { flow } = await ready({ failInstall: 'Permission denied (os error 13)' })

    await flow.restart()

    expect(flow.problem.value).toEqual({
      face: 'restart-failed',
      error: 'Permission denied (os error 13)'
    })
    expect(flow.update.value).toMatchObject({ face: 'ready', restarting: false })
  })

  test('offers the download page when the app cannot replace itself where it is', async () => {
    const { flow } = await ready({ failInstall: 'Cross-device link (os error 18)' })

    await flow.restart()

    expect(flow.problem.value).toEqual({ face: 'manual-install', version: '0.18.0-beta.5' })
    expect(flow.update.value).toBeNull()
  })
})
