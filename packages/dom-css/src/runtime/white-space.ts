/**
 * Forevector: which text nodes lay out lines of their own. White space alone lays out none where
 * CSS collapses it, but a `pre` (and `pre-wrap`, `break-spaces`) keeps its spaces, so a row of
 * them is a line: skipping the blank rows at the top of ASCII art in a `pre` put its text that
 * many rows lower than the browser draws it. `pre-line` keeps only the line breaks.
 */

/** What of an element's computed style this reads. */
interface ComputedStyle {
  getPropertyValue: (name: string) => string
}

/** How an element's white space collapses, from `white-space-collapse` or else `white-space`. */
function whiteSpaceCollapse(style: ComputedStyle): string {
  const collapse = style.getPropertyValue('white-space-collapse')
  if (collapse) return collapse
  const whiteSpace = style.getPropertyValue('white-space')
  if (whiteSpace === 'pre' || whiteSpace === 'pre-wrap') return 'preserve'
  if (whiteSpace === 'break-spaces') return 'break-spaces'
  if (whiteSpace === 'pre-line') return 'preserve-breaks'
  return 'collapse'
}

/** Whether `text` lays out lines: it has letters, or its element keeps its white space. */
export function laysOutLines<E>(
  text: { readonly data: string; readonly parentElement: E | null },
  getComputedStyle: (element: E) => ComputedStyle
): boolean {
  if (text.data.trim().length > 0) return true
  const parent = text.parentElement
  if (!parent) return false
  const collapse = whiteSpaceCollapse(getComputedStyle(parent))
  if (collapse === 'preserve-breaks') return text.data.includes('\n')
  return collapse !== 'collapse'
}
