/**
 * Forevector: the short words a task wears on a card, a row and in its detail, after Aura's:
 * the description's first line (`taskSummary`, aura-shell `components/tasks/taskFacts.tsx:10-17`),
 * how long ago (`formatAgo`, `lib/freshness.ts:11-20`, which a row prints without "ago"), and the
 * owners' face (`TaskOwnerPicker`, `components/ui/tasks-form.tsx`).
 */
import { DAY_MS, HOUR_MS, MINUTE_MS, SECOND_MS } from '@open-pencil/std/timing'

/** The first line of a description with its markdown marks taken off; undefined when blank. */
export function taskSummary(description: string): string | undefined {
  for (const raw of description.split('\n')) {
    const line = raw
      .replace(/^[#>*\-\s`]+/, '')
      .replace(/[*_`]/g, '')
      .trim()
    if (line) return line
  }
  return undefined
}

/** How long ago in Aura's whole units, rounded as `formatAgo` rounds; null under 45 seconds. */
export type Elapsed = { readonly value: number; readonly unit: 'minute' | 'hour' | 'day' }

export function elapsedUnits(since: number, now: number): Elapsed | null {
  const seconds = Math.max(0, Math.floor((now - since) / SECOND_MS))
  if (seconds < 45) return null
  const minutes = Math.round((seconds * SECOND_MS) / MINUTE_MS)
  if (minutes < 60) return { value: minutes, unit: 'minute' }
  const hours = Math.round((minutes * MINUTE_MS) / HOUR_MS)
  if (hours < 48) return { value: hours, unit: 'hour' }
  return { value: Math.round((hours * HOUR_MS) / DAY_MS), unit: 'day' }
}

const agoFormats = new Map<string, Intl.RelativeTimeFormat>()
const unitFormats = new Map<string, Intl.NumberFormat>()

function agoFormat(locale: string): Intl.RelativeTimeFormat {
  let format = agoFormats.get(locale)
  if (!format) {
    format = new Intl.RelativeTimeFormat(locale, { numeric: 'always', style: 'narrow' })
    agoFormats.set(locale, format)
  }
  return format
}

function unitFormat(locale: string, unit: Elapsed['unit']): Intl.NumberFormat {
  const key = `${locale}:${unit}`
  let format = unitFormats.get(key)
  if (!format) {
    format = new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'narrow' })
    unitFormats.set(key, format)
  }
  return format
}

/** "5m ago", "3h ago", "2d ago", as a card's foot says it; `justNow` under 45 seconds. */
export function formatAgo(since: number, now: number, locale: string, justNow: string): string {
  const elapsed = elapsedUnits(since, now)
  if (!elapsed) return justNow
  const narrow = agoFormat(locale).format(-elapsed.value, elapsed.unit)
  // Some languages' narrow style is a bare signed number ("-5 мин"); their short style reads.
  if (!/^[-+−]/.test(narrow)) return narrow
  return new Intl.RelativeTimeFormat(locale, { numeric: 'always', style: 'short' }).format(
    -elapsed.value,
    elapsed.unit
  )
}

/** "5m", "3h", "2d", as a list row's time column says it; `justNow` under 45 seconds. */
export function formatAge(since: number, now: number, locale: string, justNow: string): string {
  const elapsed = elapsedUnits(since, now)
  if (!elapsed) return justNow
  return unitFormat(locale, elapsed.unit).format(elapsed.value)
}

/** How the owners read on a picker: nobody, one or two names, or the first and how many more. */
export type OwnersFace =
  | { readonly kind: 'none' }
  | { readonly kind: 'names'; readonly names: string }
  | { readonly kind: 'more'; readonly first: string; readonly more: number }

export function ownersFace(names: readonly string[]): OwnersFace {
  if (names.length === 0) return { kind: 'none' }
  if (names.length <= 2) return { kind: 'names', names: names.join(', ') }
  return { kind: 'more', first: names[0] ?? '', more: names.length - 1 }
}
