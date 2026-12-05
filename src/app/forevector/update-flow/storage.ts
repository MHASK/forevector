/**
 * What the update flow remembers between launches: when it last asked the feed, and
 * the one version put off with Later. A value that holds something else reads as never asked and
 * nothing put off.
 */
import * as v from 'valibot'

import { DAY_MS } from '@onnich/std/timing'

export type FlowStorage = Pick<Storage, 'getItem' | 'setItem'>

export const UPDATE_LAST_CHECK_KEY = 'forevector:updates:last-check'
export const UPDATE_SNOOZE_KEY = 'forevector:updates:snoozed'
/** How long Later keeps one version quiet. */
export const UPDATE_SNOOZE_MS = DAY_MS

const snoozeRecordSchema = v.object({ version: v.string(), until: v.number() })
const snoozeJSONSchema = v.pipe(v.string(), v.parseJson(), snoozeRecordSchema)

/** `v0.18.0` and `0.18.0` name the same release. */
export function normalizeVersion(version: string): string {
  return version.trim().replace(/^v/i, '')
}

/** When the feed was last asked, or null when never. */
export function readLastCheck(storage: FlowStorage): number | null {
  const at = Number(storage.getItem(UPDATE_LAST_CHECK_KEY))
  return Number.isFinite(at) && at > 0 ? at : null
}

export function writeLastCheck(storage: FlowStorage, at: number): void {
  storage.setItem(UPDATE_LAST_CHECK_KEY, String(at))
}

/** Later on `version`: quiet until `now + ms`. One record, so a newer version replaces it. */
export function snoozeVersion(
  version: string,
  now: number,
  storage: FlowStorage,
  ms: number = UPDATE_SNOOZE_MS
): void {
  storage.setItem(
    UPDATE_SNOOZE_KEY,
    JSON.stringify({ version: normalizeVersion(version), until: now + ms })
  )
}

/** Whether `version` itself is put off; any other version never is. */
export function isSnoozed(version: string, now: number, storage: FlowStorage): boolean {
  const raw = storage.getItem(UPDATE_SNOOZE_KEY)
  if (raw === null) return false
  const parsed = v.safeParse(snoozeJSONSchema, raw)
  if (!parsed.success) return false
  return parsed.output.version === normalizeVersion(version) && now < parsed.output.until
}
