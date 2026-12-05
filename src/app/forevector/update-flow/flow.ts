/**
 * Check for Updates… in toasts on the editor window, in place of the Software Update
 * window (`shell/updater/window.ts`), which nothing opens any more.
 *
 *   any check that finds a release → download it → "Downloading update…" (✕ hides it)
 *     → "Ready — restart to update"  [See changes] [Restart]   ✕ = Later, quiet for a day
 *     → "Couldn't download the update"  [Retry]
 *   a check the person asked for also says "Checking for updates…", then "You're up to date!"
 *   or "couldn't check"; the launch and hourly checks say nothing unless they find a release.
 *
 * Restart is the only step that touches the running app: it asks the open documents to close, as
 * Quit does, then installs what was downloaded and relaunches. Nothing is installed before then.
 * The updater itself is the one the Software Update window uses (`src/app/shell/updater`).
 */
import { shallowRef, type ShallowRef } from 'vue'

import { errorMessage } from '@onnich/std/errors'
import { HOUR_MS, SECOND_MS } from '@onnich/std/timing'

import type { DownloadProgress } from '@/app/shell/updater/progress'
import { formatBytes, progressPercent } from '@/components/ui/feedback/progress'

import {
  isSnoozed,
  normalizeVersion,
  readLastCheck,
  snoozeVersion,
  writeLastCheck,
  type FlowStorage
} from './storage'

/** A check the person did not ask for asks the feed at most this often, after the launch's. */
export const BACKGROUND_CHECK_SPACING_MS = 6 * HOUR_MS
/** How long an answer with nothing to do stays on screen, such as "You're up to date!". */
export const UPDATE_NOTICE_MS = 5 * SECOND_MS

/** A release a check found, with the updater's handle to it. */
export interface FoundRelease {
  version: string
  /** The release's notes from the feed, as Markdown. */
  notes: string
  /** Fetches the release; the handle keeps it until `install`. Reports each chunk. */
  download(onProgress: (progress: DownloadProgress) => void): Promise<void>
  install(): Promise<void>
  close(): Promise<void>
}

export interface UpdateFlowBackend {
  check(): Promise<FoundRelease | null>
  /** Asks the open documents to close, as Quit does; true once they agreed. */
  confirmRestart(): Promise<boolean>
  relaunch(): Promise<void>
  storage: FlowStorage
  now(): number
}

/** The answer to Check for Updates…. */
export type CheckToast =
  | { face: 'checking' }
  | { face: 'up-to-date' }
  | { face: 'failed'; error: string }

/** The release on its way in, or waiting for Restart. */
export type UpdateToast =
  | { face: 'downloading'; version: string; progress: DownloadProgress }
  | { face: 'failed'; version: string; error: string }
  | { face: 'ready'; version: string; notes: string; restarting: boolean }

/** A problem after Ready, beside it. */
export type ProblemToast =
  | { face: 'restart-failed'; error: string }
  | { face: 'manual-install'; version: string }

export interface UpdateFlow {
  check: ShallowRef<CheckToast | null>
  update: ShallowRef<UpdateToast | null>
  problem: ShallowRef<ProblemToast | null>
  /** Check for Updates…: always asks the feed, and always answers. */
  manualCheck(): Promise<void>
  /** The launch and hourly check: says nothing unless it finds a release that is not put off. */
  backgroundCheck(): Promise<void>
  /** ✕ on the download: the toast goes, the download goes on and comes back as Ready. */
  hide(): void
  /** ✕ on Ready: this version stays quiet for a day, unless the person checks. */
  later(): void
  /** Retry on a failed download. */
  retry(): Promise<void>
  restart(): Promise<void>
  dismissCheck(): void
  dismissFailure(): void
  dismissProblem(): void
}

/**
 * Whether the app cannot replace itself where it is: a rename across volumes, or a read-only
 * place such as a mounted disk image.
 */
export function needsManualInstall(error: unknown): boolean {
  return /cross-device link|os error 18|read-only file system|os error 30/i.test(
    errorMessage(error)
  )
}

/** What the progress line shows, so a chunk that changes none of it redraws nothing. */
function progressKey({ downloaded, total }: DownloadProgress): string {
  return `${progressPercent({ value: downloaded, max: total }) ?? ''}|${formatBytes(downloaded)}|${total ?? ''}`
}

interface Download {
  release: FoundRelease
  progress: DownloadProgress
  hidden: boolean
}

export function createUpdateFlow(backend: UpdateFlowBackend): UpdateFlow {
  const check = shallowRef<CheckToast | null>(null)
  const update = shallowRef<UpdateToast | null>(null)
  const problem = shallowRef<ProblemToast | null>(null)

  // The first check of every launch asks, whenever the last launch did.
  let askedThisLaunch = false
  let asking: Promise<FoundRelease | null> | null = null
  let downloading: Download | null = null
  let failed: FoundRelease | null = null
  let ready: FoundRelease | null = null
  let restarting = false

  function ask(force: boolean): Promise<FoundRelease | null> {
    const first = !askedThisLaunch
    askedThisLaunch = true
    if (!force && !first) {
      const last = readLastCheck(backend.storage)
      if (last !== null && backend.now() - last < BACKGROUND_CHECK_SPACING_MS) {
        return Promise.resolve(null)
      }
    }
    // A second check while one runs shares its answer.
    asking ??= backend
      .check()
      .then((found) => {
        writeLastCheck(backend.storage, backend.now())
        return found
      })
      .finally(() => {
        asking = null
      })
    return asking
  }

  function holds(release: FoundRelease): boolean {
    return release === ready || release === downloading?.release || release === failed
  }

  /** Lets go of a release's handle unless the flow still holds it. */
  function letGo(release: FoundRelease | null): void {
    if (release && !holds(release)) void release.close()
  }

  function sameVersion(a: FoundRelease, b: FoundRelease): boolean {
    return normalizeVersion(a.version) === normalizeVersion(b.version)
  }

  function showDownload(): void {
    if (!downloading) return
    update.value = downloading.hidden
      ? null
      : {
          face: 'downloading',
          version: downloading.release.version,
          progress: { ...downloading.progress }
        }
  }

  function showReady(): void {
    if (!ready) return
    update.value = { face: 'ready', version: ready.version, notes: ready.notes, restarting }
  }

  async function fetch(release: FoundRelease): Promise<void> {
    const earlierFailure = failed
    failed = null
    const current: Download = { release, progress: { downloaded: 0 }, hidden: false }
    downloading = current
    letGo(earlierFailure)
    showDownload()
    try {
      await release.download((progress) => {
        if (downloading !== current) return
        const changed = progressKey(progress) !== progressKey(current.progress)
        current.progress = progress
        if (changed) showDownload()
      })
    } catch (error) {
      if (downloading !== current) return
      downloading = null
      console.warn('[Updater] The download failed', error)
      if (needsManualInstall(error)) {
        update.value = null
        problem.value = { face: 'manual-install', version: release.version }
        return
      }
      failed = release
      update.value = { face: 'failed', version: release.version, error: errorMessage(error) }
      return
    }
    if (downloading !== current) return
    downloading = null
    const earlierRelease = ready
    ready = release
    letGo(earlierRelease)
    showReady()
  }

  /** A check found `release`: download it, unless that is done or under way, and show it. */
  function offer(release: FoundRelease, manual: boolean): void {
    if (!manual && isSnoozed(release.version, backend.now(), backend.storage)) {
      letGo(release)
      return
    }
    if (ready && sameVersion(ready, release)) {
      letGo(release)
      showReady()
      return
    }
    if (downloading && sameVersion(downloading.release, release)) {
      letGo(release)
      if (manual) {
        downloading.hidden = false
        showDownload()
      }
      return
    }
    void fetch(release)
  }

  async function backgroundCheck(): Promise<void> {
    let found: FoundRelease | null
    try {
      found = await ask(false)
    } catch (error) {
      // A check nobody asked for puts nothing on screen; Check for Updates… says why.
      console.warn('[Updater] The background check failed', error)
      return
    }
    if (found) offer(found, false)
  }

  async function manualCheck(): Promise<void> {
    check.value = { face: 'checking' }
    let found: FoundRelease | null
    try {
      found = await ask(true)
    } catch (error) {
      check.value = { face: 'failed', error: errorMessage(error) }
      return
    }
    if (!found) {
      check.value = { face: 'up-to-date' }
      return
    }
    // The update toast is the answer: the download's progress, or Ready when it is in.
    check.value = null
    offer(found, true)
  }

  function hide(): void {
    if (!downloading) return
    downloading.hidden = true
    showDownload()
  }

  function later(): void {
    if (!ready || restarting) return
    snoozeVersion(ready.version, backend.now(), backend.storage)
    update.value = null
  }

  async function retry(): Promise<void> {
    const release = failed
    if (!release) return
    await fetch(release)
  }

  async function restart(): Promise<void> {
    const release = ready
    if (!release || restarting) return
    restarting = true
    showReady()
    try {
      if (!(await backend.confirmRestart())) return
      await release.install()
      await backend.relaunch()
    } catch (error) {
      console.warn('[Updater] Could not restart into the update', error)
      if (needsManualInstall(error)) {
        ready = null
        update.value = null
        letGo(release)
        problem.value = { face: 'manual-install', version: release.version }
      } else {
        problem.value = { face: 'restart-failed', error: errorMessage(error) }
      }
    } finally {
      restarting = false
      if (ready === release && update.value?.face === 'ready') showReady()
    }
  }

  function dismissCheck(): void {
    if (check.value?.face !== 'checking') check.value = null
  }

  function dismissFailure(): void {
    if (update.value?.face !== 'failed') return
    const release = failed
    failed = null
    update.value = null
    letGo(release)
  }

  function dismissProblem(): void {
    problem.value = null
  }

  return {
    check,
    update,
    problem,
    manualCheck,
    backgroundCheck,
    hide,
    later,
    retry,
    restart,
    dismissCheck,
    dismissFailure,
    dismissProblem
  }
}
