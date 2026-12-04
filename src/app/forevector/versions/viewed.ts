/**
 * Forevector: Viewed marks, this device's alone and never synced: for each branch, which frames
 * this person has looked at, by the key of the frame's render they saw (`plans/diff.md`, Viewed).
 * A mark stands while the frame's key is still the one marked; once the frame changes it reads as
 * not viewed by itself.
 */
import { useLocalStorage } from '@vueuse/core'
import * as v from 'valibot'

import type { BranchId, ViewedMarks } from './types'

const VIEWED_PREFIX = 'forevector:versions:viewed:'

const viewedSchema = v.record(v.string(), v.string())

/** The local storage key a branch's marks are kept under. */
export function viewedStorageKey(branch: BranchId): string {
  return `${VIEWED_PREFIX}${branch}`
}

/** The kept marks as stored text, read safely: anything malformed reads as none. */
function parseMarks(text: string | null): ViewedMarks {
  if (!text) return {}
  const result = v.safeParse(v.pipe(v.string(), v.parseJson(), viewedSchema), text)
  return result.success ? result.output : {}
}

/** A branch's marks, as a reactive ref that follows other windows' writes. */
export function useViewedMarks(branch: BranchId) {
  return useLocalStorage<ViewedMarks>(
    viewedStorageKey(branch),
    {},
    { serializer: { read: parseMarks, write: (marks) => JSON.stringify(marks) } }
  )
}

/** Whether a frame is viewed: marked, and with the render key it has now. */
export function isViewed(marks: ViewedMarks, frameId: string, viewKey: string): boolean {
  return marks[frameId] === viewKey
}

/** Marks with a frame marked Viewed at `viewKey`, or unmarked with null. */
export function withViewed(
  marks: ViewedMarks,
  frameId: string,
  viewKey: string | null
): ViewedMarks {
  const kept = Object.entries(marks).filter(([frame]) => frame !== frameId)
  if (viewKey !== null) kept.push([frameId, viewKey])
  return Object.fromEntries(kept)
}
