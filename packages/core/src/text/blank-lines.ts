/**
 * Forevector: CanvasKit rounds every line of a paragraph to whole pixels once one of its lines
 * holds nothing but spaces, so 8 px text on 9.6 px lines drew 10 px lines, and ASCII art imported
 * from HTML (a `<pre>` with blank rows) grew taller than its box. A line that starts with a
 * no-break space is not blank to it and keeps its height, so a blank line is laid out with its
 * first space as one: as wide in a text font, and as long in UTF-16, so offsets do not move.
 */

const NO_BREAK_SPACE = '\u00a0'
/** Whitespace CanvasKit counts as blank: any but the no-break space, which it lays out as text. */
const BLANK_LINE = /^[^\S\u00a0]+$/u
const LINE_BREAKS = new Set(['\n', '\r', '\u2028', '\u2029'])

let memoText: string | null = null
let memoStarts: readonly number[] = []

/** Where each line made only of whitespace and starting with a space starts, in `text`. */
export function blankLineStarts(text: string): readonly number[] {
  // A paragraph adds its text run by run, and asks for the same text each time.
  if (text === memoText) return memoStarts
  const starts: number[] = []
  let lineStart = 0
  for (let index = 0; index <= text.length; index++) {
    if (index < text.length && !LINE_BREAKS.has(text[index])) continue
    if (text[lineStart] === ' ' && BLANK_LINE.test(text.slice(lineStart, index))) {
      starts.push(lineStart)
    }
    lineStart = index + 1
  }
  memoText = text
  memoStarts = starts
  return starts
}

/**
 * `shown`, the part of `text` from `start` as it is drawn, with the first space of each blank line
 * in it laid out as a no-break space.
 */
export function keepBlankLineHeights(text: string, start: number, shown: string): string {
  let laidOut = shown
  for (const lineStart of blankLineStarts(text)) {
    const at = lineStart - start
    if (at < 0 || at >= laidOut.length || laidOut[at] !== ' ') continue
    laidOut = laidOut.slice(0, at) + NO_BREAK_SPACE + laidOut.slice(at + 1)
  }
  return laidOut
}
