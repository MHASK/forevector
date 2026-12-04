/**
 * What a `::before` or `::after` shows, read from its computed `content`: quoted text, with
 * `attr()` filled from the element; or a picture, for `url()`. Counters and quotes the browser
 * numbers itself are left out, as the capture keeps no counter to number them by.
 */

export interface PseudoContent {
  text: string
  /** The full address of the picture `content: url()` shows, when it shows one. */
  image?: string
}

/** A CSS string's text: its escapes read, `\a` as a new line. */
function unescape(body: string): string {
  return body.replace(/\\([0-9a-fA-F]{1,6})\s?|\\(.)/gs, (_whole, hex: string, other: string) => {
    if (hex) {
      const code = Number.parseInt(hex, 16)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    }
    return other === '\n' ? '' : other
  })
}

/** The pieces of a `content` value: strings, `attr()`, `url()`, and anything else, skipped. */
const PIECE =
  /"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|attr\(\s*([\w-]+)[^)]*\)|url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^)\s]*))\s*\)/gs

export function pseudoContent(content: string, element: Element, base: string): PseudoContent {
  let text = ''
  for (const match of content.matchAll(PIECE)) {
    // A group that did not take part is undefined, whatever the match's type says.
    const groups: readonly (string | undefined)[] = match
    const [, double, single, attr, urlDouble, urlSingle, urlBare] = groups
    if (double !== undefined || single !== undefined) {
      text += unescape(double ?? single ?? '')
    } else if (attr !== undefined) {
      text += element.getAttribute(attr) ?? ''
    } else {
      // An address that does not read shows nothing.
      const address = unescape(urlDouble ?? urlSingle ?? urlBare ?? '')
      const image = URL.canParse(address, base) ? new URL(address, base).href : ''
      if (/^(https?|data):/i.test(image)) return { text: '', image }
    }
  }
  return { text }
}
