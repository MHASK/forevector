/**
 * Forevector: a geometry blob (Figma's path commands: a command byte, then float32 x, y pairs) as
 * path text, `M0 0L120 0L120 48Z`, which a diff can read. Each coordinate prints in the shortest
 * text that reads back as the same float32, so the text gives the blob back byte for byte; a blob
 * it would not, such as one with an unknown command, a cut-short tail, NaN or -0, stays bytes.
 */
import { GeometryCommand } from '@open-pencil/scene-graph/geometry'

const LETTERS = new Map<number, string>([
  [GeometryCommand.CLOSE, 'Z'],
  [GeometryCommand.MOVE, 'M'],
  [GeometryCommand.LINE, 'L'],
  [GeometryCommand.QUAD, 'Q'],
  [GeometryCommand.CUBIC, 'C']
])
const CODES = new Map<string, number>([...LETTERS].map(([code, letter]) => [letter, code]))
/** The x, y pairs each command takes. */
const PAIRS = new Map<number, number>([
  [GeometryCommand.CLOSE, 0],
  [GeometryCommand.MOVE, 1],
  [GeometryCommand.LINE, 1],
  [GeometryCommand.QUAD, 2],
  [GeometryCommand.CUBIC, 3]
])

/** The shortest decimal text that reads back as the float32 `value`. */
export function shortestFloat32(value: number): string {
  for (let digits = 1; digits <= 9; digits++) {
    const text = String(Number(value.toPrecision(digits)))
    if (Math.fround(Number(text)) === value) return text
  }
  return String(value)
}

/** Path text of `blob`, or null when the text would not give the same bytes back. */
export function blobToPathText(blob: Uint8Array): string | null {
  const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength)
  const parts: string[] = []
  let offset = 0
  while (offset < blob.length) {
    const command = blob[offset]
    const letter = LETTERS.get(command)
    const pairs = PAIRS.get(command)
    if (letter === undefined || pairs === undefined) return null
    if (offset + 1 + pairs * 8 > blob.length) return null
    offset += 1
    const numbers: string[] = []
    for (let i = 0; i < pairs * 2; i++) {
      const value = view.getFloat32(offset + i * 4, true)
      if (!Number.isFinite(value) || Object.is(value, -0)) return null
      numbers.push(shortestFloat32(value))
    }
    offset += pairs * 8
    parts.push(numbers.length ? `${letter}${numbers.join(' ')}` : letter)
  }
  const text = parts.join('')
  const back = pathTextToBlob(text)
  if (!back || back.length !== blob.length) return null
  for (let i = 0; i < blob.length; i++) if (back[i] !== blob[i]) return null
  return text
}

/** The blob path text describes, or null for text that is not path text. */
export function pathTextToBlob(text: string): Uint8Array | null {
  const tokens = text.match(/[ZMLQC]|[^ZMLQC\s]+/g) ?? []
  const bytes: number[] = []
  const floats: number[] = []
  const layout: Array<'command' | 'float'> = []
  let index = 0
  while (index < tokens.length) {
    const code = CODES.get(tokens[index])
    if (code === undefined) return null
    index++
    const count = (PAIRS.get(code) ?? 0) * 2
    bytes.push(code)
    layout.push('command')
    for (let i = 0; i < count; i++) {
      if (index >= tokens.length) return null
      const token = tokens[index++]
      if (!/^-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(token)) return null
      floats.push(Number(token))
      layout.push('float')
    }
  }
  const out = new Uint8Array(bytes.length + floats.length * 4)
  const view = new DataView(out.buffer)
  let offset = 0
  let command = 0
  let float = 0
  for (const kind of layout) {
    if (kind === 'command') out[offset++] = bytes[command++]
    else {
      view.setFloat32(offset, floats[float++], true)
      offset += 4
    }
  }
  return out
}
