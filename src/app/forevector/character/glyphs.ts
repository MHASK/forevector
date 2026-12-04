/**
 * Forevector: the characters a picture is drawn with, and how to pick one for a patch of ink.
 *
 * Each character's ink was measured in Geist Mono (400, at 96px, in a cell 0.6 wide and 1.2 tall,
 * set on the baseline the app's mono text uses), in six parts of its cell: two across, three down.
 * A patch of a picture is sampled in the same six parts and drawn as the character whose ink
 * lies nearest, so an edge low in a cell becomes `_`, one through its middle `-`, a slope `/`, and
 * a filled, lit area a dense character. Shape and tone come from the same measure.
 */

/** Every character measured, in the order of `MEASURED`. */
const CHARACTERS =
  ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~¯·'

/** Ink per mille in each part: top start, top end, middle start, middle end, bottom start, bottom end. */
// prettier-ignore
const MEASURED = [
  0, 0, 0, 0, 0, 0, 66, 59, 131, 118, 75, 69, 132, 132, 147, 148, 0, 0, 106, 108, 464, 460, 110,
  105, 245, 228, 433, 422, 253, 263, 245, 116, 435, 426, 117, 247, 201, 134, 494, 362, 240, 260,
  73, 67, 83, 76, 0, 0, 67, 101, 325, 0, 128, 101, 106, 62, 1, 325, 107, 123, 114, 114, 293, 288,
  0, 0, 0, 0, 287, 273, 39, 35, 0, 0, 0, 0, 130, 109, 0, 0, 135, 132, 0, 0, 0, 0, 0, 0, 75, 69, 0,
  150, 129, 174, 205, 0, 184, 189, 488, 484, 196, 184, 99, 94, 130, 240, 203, 226, 195, 208, 245,
  289, 255, 194, 201, 192, 95, 405, 214, 205, 7, 195, 431, 462, 8, 128, 201, 154, 334, 312, 203,
  189, 173, 208, 458, 333, 196, 198, 192, 242, 128, 195, 131, 0, 185, 182, 402, 400, 211, 208,
  198, 191, 336, 454, 214, 172, 0, 0, 74, 67, 75, 69, 0, 0, 74, 67, 130, 109, 0, 0, 340, 232, 6,
  139, 0, 0, 316, 309, 0, 0, 0, 0, 239, 333, 141, 5, 184, 196, 107, 282, 78, 67, 144, 172, 529,
  558, 332, 200, 110, 106, 404, 401, 133, 133, 219, 180, 410, 409, 219, 202, 191, 189, 336, 139,
  194, 194, 220, 166, 316, 345, 219, 169, 219, 175, 408, 159, 219, 179, 210, 186, 399, 168, 124,
  0, 190, 187, 340, 349, 195, 257, 125, 124, 433, 426, 126, 124, 203, 196, 167, 150, 203, 196, 0,
  125, 67, 318, 207, 168, 125, 156, 548, 214, 126, 156, 124, 0, 315, 0, 211, 187, 206, 204, 582,
  574, 161, 156, 211, 124, 468, 458, 126, 212, 196, 193, 341, 340, 198, 195, 219, 190, 409, 295,
  125, 0, 196, 193, 367, 369, 210, 335, 235, 176, 426, 399, 126, 125, 203, 190, 324, 323, 199,
  212, 234, 227, 167, 150, 66, 59, 125, 124, 320, 316, 193, 190, 133, 133, 329, 329, 110, 106,
  164, 162, 571, 566, 206, 206, 144, 141, 323, 317, 142, 145, 141, 141, 260, 257, 65, 61, 186,
  249, 192, 179, 259, 194, 198, 109, 296, 0, 253, 109, 150, 0, 183, 120, 0, 205, 112, 196, 0, 298,
  112, 251, 111, 108, 151, 151, 0, 0, 0, 0, 0, 0, 168, 165, 106, 82, 11, 48, 0, 0, 0, 0, 381, 387,
  212, 227, 120, 0, 425, 376, 226, 200, 0, 0, 351, 239, 175, 188, 0, 122, 379, 423, 203, 222, 0,
  0, 449, 384, 179, 185, 92, 166, 406, 152, 121, 0, 0, 0, 363, 418, 332, 405, 120, 0, 390, 352,
  121, 123, 18, 67, 181, 250, 165, 229, 0, 87, 128, 325, 139, 250, 120, 0, 440, 314, 122, 150,
  180, 50, 109, 200, 190, 204, 0, 0, 536, 485, 187, 179, 0, 0, 381, 347, 122, 122, 0, 0, 360, 356,
  184, 181, 0, 0, 409, 368, 352, 193, 0, 0, 372, 403, 196, 350, 0, 0, 341, 206, 198, 135, 0, 0,
  360, 344, 185, 189, 69, 9, 392, 179, 78, 165, 0, 0, 289, 290, 183, 203, 0, 0, 313, 313, 111,
  108, 0, 0, 472, 467, 189, 190, 0, 0, 314, 313, 146, 144, 0, 0, 314, 311, 246, 146, 0, 0, 260,
  316, 227, 151, 73, 167, 319, 37, 119, 181, 77, 68, 156, 138, 106, 93, 173, 67, 47, 308, 192,
  110, 0, 0, 221, 215, 0, 0, 95, 91, 0, 0, 0, 0, 0, 0, 75, 68, 0, 0
]

/** Which characters a picture may use. */
export type GlyphSet = 'full' | 'art' | 'line'

/** Strokes and points only, for hairline drawing: no letters or dense fills. */
const LINE_CHARACTERS = " .,'`-_|/\\()^v~:;!¯·=+*"
/**
 * Pictures: every mark and a few letters with clean shapes, so a lit surface reads as texture,
 * never as words.
 */
const ART_CHARACTERS = ` !"#$%&'()*+,-./:;<=>?@[\\]^_\`{|}~¯·ocvxil`

const PARTS = 6
/**
 * How much ink a hairline's character has, as the length of its six parts' measure: lighter is a
 * dot, heavier a double or a dense mark.
 */
const LINE_LIGHT = 0.3
const LINE_HEAVY = 0.7
/** Levels each part's ink is rounded to before looking a character up. */
const LEVELS = 8

interface Table {
  codes: Uint16Array
  shapes: Float32Array
  /** Characters picked so far, by rounded ink, plus one; 0 is not looked up yet. */
  picked: Uint8Array
}

let scale: Float32Array | null = null

/** Each part's ink over the most any character has there, so full ink in every part is 1. */
function partScale(): Float32Array {
  if (scale) return scale
  scale = new Float32Array(PARTS)
  for (let i = 0; i < MEASURED.length; i++) {
    const part = i % PARTS
    scale[part] = Math.max(scale[part], MEASURED[i] / 1000)
  }
  return scale
}

const tables = new Map<GlyphSet, Table>()

function table(set: GlyphSet): Table {
  const known = tables.get(set)
  if (known) return known
  const parts = partScale()
  const allowed = { line: LINE_CHARACTERS, art: ART_CHARACTERS, full: CHARACTERS }[set]
  const chosen = Array.from(
    { length: CHARACTERS.length },
    (_, i) => [CHARACTERS[i], i] as const
  ).filter(([ch]) => allowed.includes(ch))
  const codes = new Uint16Array(chosen.length)
  const shapes = new Float32Array(chosen.length * PARTS)
  chosen.forEach(([ch, i], n) => {
    codes[n] = ch.charCodeAt(0)
    for (let p = 0; p < PARTS; p++)
      shapes[n * PARTS + p] = MEASURED[i * PARTS + p] / 1000 / parts[p]
  })
  const made: Table = { codes, shapes, picked: new Uint8Array(LEVELS ** PARTS) }
  tables.set(set, made)
  return made
}

const SPACE = 32

/**
 * The character for six parts of ink, each from 0 to 1 in the order of `MEASURED`, read from
 * `ink` at `offset`. Looks are rounded to eight levels a part and remembered, so a frame costs a
 * table read a cell.
 */
export function glyphFor(ink: ArrayLike<number>, offset = 0, set: GlyphSet = 'full'): number {
  let key = 0
  let any = false
  for (let p = PARTS - 1; p >= 0; p--) {
    const level = Math.round(Math.min(1, Math.max(0, ink[offset + p])) * (LEVELS - 1))
    if (level > 0) any = true
    key = key * LEVELS + level
  }
  if (!any) return SPACE
  const t = table(set)
  const known = t.picked[key]
  if (known) return t.codes[known - 1]
  const want = new Float32Array(PARTS)
  let rest = key
  for (let p = 0; p < PARTS; p++) {
    want[p] = (rest % LEVELS) / (LEVELS - 1)
    rest = Math.floor(rest / LEVELS)
  }
  let best = 0
  let bestDistance = Infinity
  const shaped = set === 'line'
  let wantLength = 0
  for (let p = 0; p < PARTS; p++) wantLength += want[p] * want[p]
  wantLength = Math.sqrt(wantLength)
  for (let n = 0; n < t.codes.length; n++) {
    let distance = 0
    if (shaped) {
      // A line is matched by where its ink lies, whatever its strength: the most alike shape,
      // and of those the one nearest a hairline's weight.
      let dot = 0
      let length = 0
      for (let p = 0; p < PARTS; p++) {
        const s = t.shapes[n * PARTS + p]
        dot += s * want[p]
        length += s * s
      }
      length = Math.sqrt(length)
      if (length === 0) continue
      const weight = Math.max(0, LINE_LIGHT - length, length - LINE_HEAVY)
      distance = 1 - dot / (length * wantLength) + weight * weight
    } else {
      for (let p = 0; p < PARTS; p++) {
        const d = t.shapes[n * PARTS + p] - want[p]
        distance += d * d
      }
    }
    if (distance < bestDistance) {
      bestDistance = distance
      best = n
    }
  }
  t.picked[key] = best + 1
  return t.codes[best]
}

/** The ramp an even tone is drawn with, light to dense: marks that read as texture, not shape. */
const RAMP = ' ·.-:=+*#%@'
let ramp: { codes: Uint16Array; inks: Float32Array } | null = null

function rampTable() {
  if (ramp) return ramp
  const parts = partScale()
  const codes = new Uint16Array(RAMP.length)
  const inks = new Float32Array(RAMP.length)
  for (let n = 0; n < RAMP.length; n++) {
    const i = CHARACTERS.indexOf(RAMP[n])
    codes[n] = RAMP.charCodeAt(n)
    let sum = 0
    for (let p = 0; p < PARTS; p++) sum += MEASURED[i * PARTS + p] / 1000 / parts[p]
    inks[n] = sum / PARTS
  }
  ramp = { codes, inks }
  return ramp
}

/**
 * The character for an even tone, `ink` being the mean of a cell's six parts. Between two steps
 * of the ramp it takes the lighter or the denser by `threshold` (0 to 1, from an ordered dither),
 * so a smooth gradient becomes a fine, stable texture.
 */
export function toneGlyph(ink: number, threshold: number): number {
  const { codes, inks } = rampTable()
  if (ink <= inks[1] * threshold) return SPACE
  for (let n = 1; n < inks.length; n++) {
    if (ink < inks[n]) {
      const between = (ink - inks[n - 1]) / (inks[n] - inks[n - 1])
      return codes[between > threshold ? n : n - 1]
    }
  }
  return codes[codes.length - 1]
}

/** How much ink a character has over its whole cell, from 0 to 1, for tests and tuning. */
export function inkOf(ch: string): number {
  const i = CHARACTERS.indexOf(ch)
  if (i === -1) return 0
  let sum = 0
  for (let p = 0; p < PARTS; p++) sum += MEASURED[i * PARTS + p] / 1000
  return sum / PARTS
}
