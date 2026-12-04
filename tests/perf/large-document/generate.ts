/**
 * Writes the large benchmark document as a `.fig`.
 *
 *   bun tests/perf/large-document/generate.ts [out.fig] [--pages 4] [--screens 12]
 *
 * Text is shaped and saved with its glyphs, as Figma saves it, from the bundled Inter registered
 * under each family's name: the file names nine families, and a machine opening it finds some
 * of them nowhere.
 */

import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { exportFigFile } from '@open-pencil/core/io/formats/fig'
import { computeAllLayouts } from '@open-pencil/core/layout'
import { fontManager } from '@open-pencil/core/text'

import { printJSON, readArgs, writeBytes } from './args'
import { buildLargeDocument, LARGE_DOCUMENT_FONTS, largeDocumentStats } from './scene'

const { options: values, positionals } = readArgs({
  pages: '4',
  screens: '12'
})

const out = positionals[0] ?? 'large-document.fig'
// No web fonts: the file must not depend on the network.
fontManager.setOnlineFontProviders({})
const ck = await getCanvasKit()

/** A picture of soft bands and discs, different for each index. */
function encodeImage(index: number): Uint8Array {
  const surface = ck.MakeSurface(480, 320)
  if (!surface) throw new Error('CanvasKit could not make a surface')
  try {
    const canvas = surface.getCanvas()
    const paint = new ck.Paint()
    const hue = (index * 47) % 360
    canvas.clear(ck.Color(40 + (hue % 120), 60 + ((hue * 3) % 120), 120 + (hue % 100), 1))
    for (let disc = 0; disc < 12; disc++) {
      paint.setColor(
        ck.Color((disc * 37 + hue) % 255, (disc * 71) % 255, (disc * 13 + 90) % 255, 0.6)
      )
      canvas.drawCircle(
        ((disc * 97 + index * 31) % 480) + 0.5,
        ((disc * 53) % 320) + 0.5,
        30 + disc * 6,
        paint
      )
    }
    paint.delete()
    const image = surface.makeImageSnapshot()
    const bytes = image.encodeToBytes()
    image.delete()
    if (!bytes) throw new Error('CanvasKit could not encode a picture')
    return bytes
  } finally {
    surface.dispose()
  }
}

const started = performance.now()
const graph = buildLargeDocument({
  pages: Number(values.pages),
  screensPerPage: Number(values.screens),
  encodeImage
})
const built = performance.now()
computeAllLayouts(graph)
const laidOut = performance.now()

// Every family the file names is shaped in Inter, so each text saves its glyphs.
const inter = await fontManager.loadFont('Inter', 'Regular')
const interItalic = await fontManager.loadFont('Inter', 'Regular Italic')
if (!inter || !interItalic) throw new Error('The bundled Inter did not load')
for (const { family } of LARGE_DOCUMENT_FONTS) {
  for (const style of ['Regular', 'Medium', 'SemiBold', 'Semi Bold', 'Bold'])
    await fontManager.markLoaded(family, style, inter, 'bundled')
  await fontManager.markLoaded(family, 'Italic', interItalic, 'bundled')
}

const bytes = await exportFigFile(graph, { documentName: 'Large benchmark' })
const exported = performance.now()
await writeBytes(out, bytes)

await printJSON({
  out,
  bytes: bytes.byteLength,
  ...largeDocumentStats(graph),
  buildMs: Math.round(built - started),
  layoutMs: Math.round(laidOut - built),
  exportMs: Math.round(exported - laidOut)
})
