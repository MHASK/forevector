import { createSharedComposable, useNow } from '@vueuse/core'

import { DAY_MS, HOUR_MS, MINUTE_MS } from '@open-pencil/std/timing'
import { useLocale, useMessages } from '@open-pencil/vue/i18n'

/** Days that count as a month, and as a year, when a change is that long ago. */
const MONTH_DAYS = 30
const YEAR_DAYS = 365

const formats = new Map<string, Intl.RelativeTimeFormat>()

function relativeFormat(locale: string): Intl.RelativeTimeFormat {
  let found = formats.get(locale)
  if (!found) {
    found = new Intl.RelativeTimeFormat(locale, { numeric: 'always', style: 'long' })
    formats.set(locale, found)
  }
  return found
}

/** Milliseconds since `value`; `null` for a missing date, or the zero date of a file that never reported one. */
export function elapsedSince(value: string, now: number): number | null {
  const time = Date.parse(value)
  if (!Number.isFinite(time) || time === 0) return null
  return Math.max(0, now - time)
}

/**
 * A minute or more ago in whole units, as Figma's file browser counts: "2 hours ago", "1 day ago",
 * "3 months ago", "1 year ago".
 */
export function formatElapsed(elapsed: number, locale: string): string {
  const format = relativeFormat(locale)
  if (elapsed < HOUR_MS)
    return format.format(-Math.max(1, Math.floor(elapsed / MINUTE_MS)), 'minute')
  if (elapsed < DAY_MS) return format.format(-Math.floor(elapsed / HOUR_MS), 'hour')
  const days = Math.floor(elapsed / DAY_MS)
  if (days < MONTH_DAYS) return format.format(-days, 'day')
  if (days < YEAR_DAYS) return format.format(-Math.floor(days / MONTH_DAYS), 'month')
  return format.format(-Math.floor(days / YEAR_DAYS), 'year')
}

/** One clock for every card, so "Edited just now" turns into "Edited 1 minute ago" on its own. */
const useEditedClock = createSharedComposable(() => useNow({ interval: MINUTE_MS }))

/** Forevector: when a file was last changed, as Home's cards and list rows say it. */
export function useEditedTime() {
  const { locale } = useLocale()
  const files = useMessages('files')
  const now = useEditedClock()
  return {
    /** "2 hours ago", for the list's Last modified column. */
    ago(value: string): string {
      const elapsed = elapsedSince(value, now.value.getTime())
      if (elapsed === null) return ''
      return elapsed < MINUTE_MS ? files.value.justNow : formatElapsed(elapsed, locale.value)
    },
    /** "Edited 2 hours ago", under a card's name. */
    edited(value: string): string {
      const elapsed = elapsedSince(value, now.value.getTime())
      if (elapsed === null) return ''
      if (elapsed < MINUTE_MS) return files.value.editedJustNow
      return files.value.editedAgo({ time: formatElapsed(elapsed, locale.value) })
    },
    /** "Viewed 2 hours ago", under a card that was opened rather than changed. */
    viewed(value: string): string {
      const elapsed = elapsedSince(value, now.value.getTime())
      if (elapsed === null) return ''
      if (elapsed < MINUTE_MS) return files.value.viewedJustNow
      return files.value.viewedAgo({ time: formatElapsed(elapsed, locale.value) })
    }
  }
}
