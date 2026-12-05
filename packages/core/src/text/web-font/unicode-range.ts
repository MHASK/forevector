/**
 * Which characters a face's CSS `unicode-range` holds, for the faces of a split family
 * (`./resolver`). Each range is read once, and looked up in the characters' code points sorted:
 * asked range by range for every character, a page of 20,000 ideographs held the main thread for
 * seconds.
 */

/** A `unicode-range` span: its first and last code point. */
type UnicodeSpan = readonly [low: number, high: number]

/** Each face's `unicode-range`, read once however many characters ask of it. */
const unicodeSpansOf = new WeakMap<readonly string[], readonly UnicodeSpan[]>()

/** A face's `unicode-range` (`U+3000-303F`, `U+4E??`) as the spans of code points it holds. */
function unicodeSpans(range: readonly string[]): readonly UnicodeSpan[] {
  let spans = unicodeSpansOf.get(range)
  if (!spans) {
    spans = range.map((part) => {
      const [start = '', end = start] = part.trim().replace(/^U\+/iu, '').split('-')
      const low = Number.parseInt(start.replaceAll('?', '0'), 16)
      const high = Number.parseInt(end.replaceAll('?', 'F'), 16)
      return [low, high] as const
    })
    unicodeSpansOf.set(range, spans)
  }
  return spans
}

/** Whether a face's `unicode-range` holds `codePoint`. */
export function inUnicodeRange(range: readonly string[], codePoint: number): boolean {
  return unicodeSpans(range).some(([low, high]) => codePoint >= low && codePoint <= high)
}

/** The index of the first of `ascending` at or past `value`; its length when none is. */
function firstAtLeast(ascending: readonly number[], value: number): number {
  let low = 0
  let high = ascending.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (ascending[middle] < value) low = middle + 1
    else high = middle
  }
  return low
}

/** Whether a face's `unicode-range` holds one of `ascending`, code points in ascending order. */
export function holdsAnyOf(range: readonly string[], ascending: readonly number[]): boolean {
  return unicodeSpans(range).some(([low, high]) => {
    const first = firstAtLeast(ascending, low)
    return first < ascending.length && ascending[first] <= high
  })
}

/** The distinct code points of `characters`, in ascending order. */
export function ascendingCodePoints(characters: string): number[] {
  const codePoints = new Set(Array.from(characters, (character) => character.codePointAt(0) ?? 0))
  return [...codePoints].toSorted((a, b) => a - b)
}
