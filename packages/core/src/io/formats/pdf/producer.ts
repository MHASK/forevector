/**
 * Forevector: the PDF's Producer. The prebuilt CanvasKit this package pins (`packages/canvaskit`)
 * writes `OpenPencil (Skia/PDF)` there, as a literal string in the Info dictionary with its
 * parentheses escaped, and no XMP metadata. The value is rewritten in place, byte for byte, so
 * every offset in the cross-reference table still points at its object: the new string needs no
 * escapes and is two bytes shorter, and two spaces after it, between tokens, make up the length.
 */

const SKIA_PRODUCER = '/Producer (OpenPencil \\(Skia/PDF\\))'
/** What a PDF names as its Producer. */
export const PDF_PRODUCER = 'Tomadora via Skia/PDF'
const PRODUCER = `/Producer (${PDF_PRODUCER})  `

/** Length of an entry of a cross-reference table, its line end included. */
const XREF_ENTRY_LENGTH = 20

/** Where the object `id` starts, as the PDF's last cross-reference table says; null if unread. */
function objectOffset(text: string, id: number): number | null {
  const startxref = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(text)
  if (!startxref) return null
  const table = /^xref\r?\n0 (\d+)\r?\n/.exec(text.slice(Number(startxref[1])))
  if (!table || id >= Number(table[1])) return null
  const entry = Number(startxref[1]) + table[0].length + id * XREF_ENTRY_LENGTH
  const offset = /^(\d{10}) \d{5} n/.exec(text.slice(entry, entry + XREF_ENTRY_LENGTH))
  return offset ? Number(offset[1]) : null
}

/**
 * The PDF with Skia's Producer in its Info dictionary replaced by Tomadora's, at the same length;
 * the PDF as it was when its Info dictionary does not hold Skia's.
 */
export function withTomadoraProducer(data: Uint8Array): Uint8Array {
  const text = new TextDecoder('latin1').decode(data)
  const info = /\/Info (\d+) 0 R/.exec(text.slice(text.lastIndexOf('trailer')))
  const start = info ? objectOffset(text, Number(info[1])) : null
  if (!info || start === null || !text.startsWith(`${info[1]} 0 obj`, start)) return data
  const end = text.indexOf('endobj', start)
  const at = text.indexOf(SKIA_PRODUCER, start)
  if (end === -1 || at === -1 || at > end) return data
  const rebranded = data.slice()
  rebranded.set(new TextEncoder().encode(PRODUCER), at)
  return rebranded
}
