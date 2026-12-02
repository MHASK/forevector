/** A time in seconds as a video player shows it: `m:ss`, whole seconds, rounded down. */
export function clockTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/** A time typed as `m:ss` (seconds may have a fraction) or as plain seconds; null otherwise. */
export function parseClockTime(text: string): number | null {
  const match = /^\s*(?:(\d+):)?(\d+(?:\.\d+)?)\s*$/.exec(text)
  if (!match) return null
  const [, minutes = '0', seconds = '0'] = match
  return Number(minutes) * 60 + Number(seconds)
}
