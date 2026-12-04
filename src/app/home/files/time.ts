/**
 * Forevector: how long ago a file was active, as Aura's Home and Board say it: the age ladder of
 * aura-shared `relativeTime.ts:128-145` (now, 42s, 9m, 3h, 5d, 3w) up to a month, then the day
 * (`workspacesModel.ts:125-131`, `calendarDate.ts:50-80`), with the year once it is another year's.
 * A row says the age alone, as Aura's drops " ago" (`cloud-home.tsx:429`); a card says it in full
 * (`workspace-preview-card.tsx:105`). Units come from `Intl` in the reader's language, which in
 * English reads exactly as Aura's.
 */
import { DAY_MS, HOUR_MS, MINUTE_MS, SECOND_MS } from '@open-pencil/std/timing'

const NOW_MS = 5 * SECOND_MS
const WEEK_MS = 7 * DAY_MS
/** Past this a file names its day rather than an age (`workspacesModel.ts:128`). */
const MONTH_MS = 30 * DAY_MS

type AgeUnit = 'second' | 'minute' | 'hour' | 'day' | 'week'

/** The age in its largest whole unit under a month, or null once it names a day instead. */
function ageOf(elapsed: number): { value: number; unit: AgeUnit } | null {
  if (elapsed < MINUTE_MS) return { value: Math.floor(elapsed / SECOND_MS), unit: 'second' }
  if (elapsed < HOUR_MS) return { value: Math.floor(elapsed / MINUTE_MS), unit: 'minute' }
  if (elapsed < DAY_MS) return { value: Math.floor(elapsed / HOUR_MS), unit: 'hour' }
  if (elapsed < WEEK_MS) return { value: Math.floor(elapsed / DAY_MS), unit: 'day' }
  if (elapsed < MONTH_MS) return { value: Math.floor(elapsed / WEEK_MS), unit: 'week' }
  return null
}

function dayOf(at: number, now: number, locale: string): string {
  const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear()
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : 'numeric'
  }).format(at)
}

export interface AgeLabelOptions {
  /** What a time under five seconds old says. */
  justNow: string
  /** The full form, "9m ago", for a card; a row's "9m" otherwise. */
  prose?: boolean
}

/** When `at` was, from `now`, both in ms; empty for an unknown time. */
export function ageLabel(
  at: number,
  now: number,
  locale: string,
  { justNow, prose = false }: AgeLabelOptions
): string {
  if (!Number.isFinite(at) || at <= 0) return ''
  const elapsed = Math.max(0, now - at)
  if (elapsed < NOW_MS) return justNow
  const age = ageOf(elapsed)
  if (!age) return dayOf(at, now, locale)
  if (prose)
    return new Intl.RelativeTimeFormat(locale, { style: 'narrow', numeric: 'always' }).format(
      -age.value,
      age.unit
    )
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: age.unit,
    unitDisplay: 'narrow'
  }).format(age.value)
}
