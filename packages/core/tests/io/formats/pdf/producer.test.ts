import { beforeAll, describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import { exportPDFDocument } from '#core/io/formats/pdf'
import { PDF_PRODUCER, withTomadoraProducer } from '#core/io/formats/pdf/producer'
import { fontManager } from '#core/text/font/manager'

// Forevector: the Producer CanvasKit writes is rewritten to Tomadora's, in place.

beforeAll(async () => {
  const inter = expectDefined(await fontManager.fetchBundledFont('/InterVariable.ttf'), 'Inter')
  await fontManager.markLoaded('Inter', 'Regular', inter)
})

const latin1 = (data: Uint8Array) => new TextDecoder('latin1').decode(data)

/** A PDF of a red square and a line of text, with `title`. */
async function exported(title?: string): Promise<string> {
  const graph = new SceneGraph()
  const pageId = graph.getPages()[0].id
  const square = graph.createNode('RECTANGLE', pageId, {
    width: 40,
    height: 40,
    fills: [{ type: 'SOLID', color: { r: 1, g: 0, b: 0, a: 1 }, opacity: 1, visible: true }]
  })
  const text = graph.createNode('TEXT', pageId, {
    y: 60,
    text: 'OpenPencil drawn as text',
    fontSize: 24,
    textAutoResize: 'WIDTH_AND_HEIGHT'
  })
  const result = await exportPDFDocument(graph, [{ pageId, nodeIds: [square.id, text.id] }], {
    title
  })
  return latin1(expectDefined(result, 'PDF').data)
}

/** The offset of each object in use, as the PDF's cross-reference table gives it. */
function crossReferences(text: string): { offsets: Map<number, number>; size: number } {
  const startxref = Number(
    expectDefined(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(text), 'startxref')[1]
  )
  const [header, size] = expectDefined(/^xref\r?\n0 (\d+)\r?\n/.exec(text.slice(startxref)), 'xref')
  const offsets = new Map<number, number>()
  for (let id = 0; id < Number(size); id++) {
    const at = startxref + header.length + id * 20
    const [, offset, kind] = expectDefined(/^(\d{10}) \d{5} ([nf])/.exec(text.slice(at)), 'entry')
    if (kind === 'n') offsets.set(id, Number(offset))
  }
  return { offsets, size: Number(size) }
}

/** The literal string `key` holds in the object starting at `from`, its escapes read. */
function literal(text: string, key: string, from: number): string {
  let index = text.indexOf(`${key} (`, from) + key.length + 2
  let depth = 1
  let value = ''
  while (index < text.length) {
    const char = text[index++]
    if (char === '\\') {
      value += text[index++]
    } else if (char === ')' && --depth === 0) {
      return value
    } else {
      if (char === '(') depth++
      value += char
    }
  }
  throw new Error(`${key} has no end`)
}

describe('the PDF’s Producer', () => {
  test('names Tomadora, and every object is still where the cross-references say', async () => {
    const text = await exported('Plain title')
    const { offsets, size } = crossReferences(text)
    expect(offsets.size).toBeGreaterThan(3)
    for (const [id, offset] of offsets) {
      expect(text.startsWith(`${id} 0 obj`, offset)).toBeTrue()
      expect(text.indexOf('endobj', offset)).toBeGreaterThan(offset)
    }
    const trailer = text.slice(text.lastIndexOf('trailer'))
    expect(trailer).toContain(`/Size ${size}`)
    const info = Number(expectDefined(/\/Info (\d+) 0 R/.exec(trailer), 'Info')[1])
    const at = expectDefined(offsets.get(info), 'Info offset')
    expect(literal(text, '/Producer', at)).toBe(PDF_PRODUCER)
    expect(literal(text, '/Creator', at)).toBe('Tomadora')
    expect(literal(text, '/Title', at)).toBe('Plain title')
    expect(text).not.toContain('OpenPencil')
  })

  test('changes only the Producer, not a title that reads like it', async () => {
    const text = await exported('OpenPencil (Skia/PDF)')
    const info = expectDefined(crossReferences(text).offsets.get(1), 'Info')
    expect(literal(text, '/Title', info)).toBe('OpenPencil (Skia/PDF)')
    expect(literal(text, '/Producer', info)).toBe(PDF_PRODUCER)
  })

  test('leaves a PDF alone when its Info dictionary holds another Producer', () => {
    const other = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<</Producer (Other)>>\nendobj\n')
    expect(withTomadoraProducer(other)).toBe(other)
  })
})
