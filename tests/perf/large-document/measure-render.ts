/**
 * Draws the first page of a `.fig` with the canvas's tiled renderer under Bun, on CanvasKit's
 * software backend, and times the frames until every visible tile is drawn, then a pan. The
 * software backend rasterizes slower than a GPU, so compare runs with each other, not with the
 * app; the JavaScript side (traversal, picture recording, text) costs the same.
 *
 *   bun tests/perf/large-document/measure-render.ts large-document.fig [--zoom fit|0.25] [--fonts live|saved] [--png first.png]
 *   bun --cpu-prof tests/perf/large-document/measure-render.ts large-document.fig
 *
 * `--fonts live` registers the bundled Inter under every family, so text lays out live as with
 * its fonts installed; `saved` leaves the families missing, so text draws its saved glyphs.
 */

import { CryptoHasher } from 'bun'

import { createEditor } from '@open-pencil/core'
import { SkiaRenderer } from '@open-pencil/core/canvas'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { parseFigFile } from '@open-pencil/core/io/formats/fig'
import { fontManager } from '@open-pencil/core/text'

import { cpuMs, printJSON, readArgs, readBytes, writeBytes } from './args'
import { LARGE_DOCUMENT_FONTS } from './scene'

const { options: values, positionals } = readArgs({
  zoom: 'fit',
  fonts: 'live',
  width: '1600',
  height: '1000',
  png: ''
})

const path = positionals[0]
if (!path) throw new Error('Name the .fig to draw')
const width = Number(values.width)
const height = Number(values.height)

// No web fonts: a run must not depend on the network.
fontManager.setOnlineFontProviders({})
const ck = await getCanvasKit()
const bytes = await readBytes(path)
const graph = await parseFigFile(bytes, { populate: 'none' })
const page = graph.getPages().at(0)
if (!page) throw new Error('The document has no pages')
const editor = createEditor({ graph, skipInitialGraphSetup: true })
await editor.loadPageNodes(page.id)

if (values.fonts === 'live') {
  const inter = await fontManager.loadFont('Inter', 'Regular')
  const italic = await fontManager.loadFont('Inter', 'Regular Italic')
  if (!inter || !italic) throw new Error('The bundled Inter did not load')
  for (const { family } of LARGE_DOCUMENT_FONTS) {
    for (const style of ['Regular', 'Medium', 'SemiBold', 'Semi Bold', 'Bold'])
      await fontManager.markLoaded(family, style, inter, 'bundled')
    await fontManager.markLoaded(family, 'Italic', italic, 'bundled')
  }
}

const surface = ck.MakeSurface(width, height)
if (!surface) throw new Error('CanvasKit could not make a surface')
const renderer = new SkiaRenderer(ck, surface)
await renderer.loadFonts()
renderer.pageId = page.id
renderer.viewportWidth = width
renderer.viewportHeight = height
renderer.dpr = 1
renderer.showRulers = false

let x0 = Infinity
let y0 = Infinity
let x1 = -Infinity
let y1 = -Infinity
for (const child of graph.getChildren(page.id)) {
  const b = graph.getAbsoluteBounds(child.id)
  x0 = Math.min(x0, b.x)
  y0 = Math.min(y0, b.y)
  x1 = Math.max(x1, b.x + b.width)
  y1 = Math.max(y1, b.y + b.height)
}
const zoom =
  values.zoom === 'fit'
    ? Math.min(width / (x1 - x0), height / (y1 - y0)) * 0.95
    : Number(values.zoom)
const centerX = values.zoom === 'fit' ? (x0 + x1) / 2 : x0 + (x1 - x0) * 0.35
const centerY = values.zoom === 'fit' ? (y0 + y1) / 2 : y0 + (y1 - y0) * 0.3
renderer.zoom = zoom
renderer.panX = width / 2 - centerX * zoom
renderer.panY = height / 2 - centerY * zoom

const sceneVersion = 1
const frames: number[] = []
const started = performance.now()
const cpuStarted = cpuMs()
let rendered = 0
do {
  const frameStart = performance.now()
  renderer.render(graph, new Set(), {}, sceneVersion, 'scene')
  frames.push(performance.now() - frameStart)
  rendered++
} while ((renderer.tiledScenePending || !renderer.tiledSceneCovered) && rendered < 5000)
const firstFrameMs = performance.now() - started
const firstFrameCpuMs = cpuMs() - cpuStarted
// What the settled first screen shows, to tell a change that draws the same from one that doesn't.
const firstImage = surface.makeImageSnapshot()
const firstPixels = firstImage.readPixels(0, 0, {
  width,
  height,
  colorType: ck.ColorType.RGBA_8888,
  alphaType: ck.AlphaType.Unpremul,
  colorSpace: ck.ColorSpace.SRGB
})
const firstPNG = values.png ? firstImage.encodeToBytes() : null
firstImage.delete()
if (firstPNG) await writeBytes(values.png, firstPNG)
const firstFrameHash = firstPixels
  ? new CryptoHasher('sha1').update(firstPixels).digest('hex').slice(0, 16)
  : null

// A pan of 40 screen pixels a frame over 60 frames, each drawing what it can within its budget.
renderer.navigationPhase = 'pan'
const panFrames: number[] = []
const panCpuStarted = cpuMs()
for (let frame = 0; frame < 60; frame++) {
  renderer.panY -= 40
  renderer.navigationGeneration++
  const frameStart = performance.now()
  renderer.render(graph, new Set(), {}, sceneVersion, 'scene')
  panFrames.push(performance.now() - frameStart)
}
const panCpuMs = cpuMs() - panCpuStarted
renderer.navigationPhase = 'idle'
const settleStart = performance.now()
let settleFrames = 0
do {
  renderer.render(graph, new Set(), {}, sceneVersion, 'scene')
  settleFrames++
} while ((renderer.tiledScenePending || !renderer.tiledSceneCovered) && settleFrames < 5000)
const settleMs = performance.now() - settleStart

function describe(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b)
  const at = (p: number) =>
    Math.round(sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0)
  return { frames: samples.length, median: at(0.5), p95: at(0.95), max: at(1) }
}

let layers = 0
let texts = 0
const visit = (id: string) => {
  for (const node of graph.getChildren(id)) {
    layers++
    if (node.type === 'TEXT') texts++
    visit(node.id)
  }
}
visit(page.id)

await printJSON({
  file: path,
  layers,
  texts,
  fonts: values.fonts,
  zoom: Math.round(zoom * 1000) / 1000,
  firstFrameMs: Math.round(firstFrameMs),
  firstFrameCpuMs: Math.round(firstFrameCpuMs),
  firstFrameHash,
  panCpuMs: Math.round(panCpuMs),
  firstFrame: describe(frames),
  pan: describe(panFrames),
  settleAfterPanMs: Math.round(settleMs),
  settleFrames
})
renderer.destroy()
editor.dispose()
