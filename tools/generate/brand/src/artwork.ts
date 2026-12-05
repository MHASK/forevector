import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { stringToSvg as stringToSVG } from '@realfavicongenerator/generate-favicon'
import type { ImageAdapter } from '@realfavicongenerator/generate-favicon'
import { getNodeImageAdapter } from '@realfavicongenerator/image-adapter-node'

import { brand } from './config.ts'

export async function loadArtwork(root: string) {
  const adapter = await getNodeImageAdapter()
  const main = await readFile(join(root, 'assets/brand/mark.svg'), 'utf8')
  const micro = await readFile(join(root, 'assets/brand/mark-micro.svg'), 'utf8')
  return { adapter, main, micro }
}

/**
 * The masters draw in `currentColor`, which an image has none of, so every file made
 * from them names its color: ink on light interfaces, paper on dark ones, flat for monochrome.
 */
export function recolor(
  source: string,
  adapter: ImageAdapter,
  mode: 'light' | 'dark' | 'mono' | 'mono-dark'
) {
  const colors = {
    light: brand.foreground,
    dark: brand.paper,
    mono: brand.darkBackground,
    'mono-dark': brand.monoLight
  }
  return stringToSVG(source, adapter).attr('fill', colors[mode]).svg()
}

/** The macOS-like squircle, a superellipse (n = 5) drawn with line segments, in a `size` box. */
export function squircle(size: number, x = 0, y = 0): string {
  const steps = 360
  const half = size / 2
  const at = (value: number) => Number(value.toFixed(1))
  const points = Array.from({ length: steps }, (_, step) => {
    const angle = (2 * Math.PI * step) / steps
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const px = x + half + half * Math.sign(cos) * Math.abs(cos) ** (2 / brand.squircleExponent)
    const py = y + half + half * Math.sign(sin) * Math.abs(sin) ** (2 / brand.squircleExponent)
    return `${at(px)} ${at(py)}`
  })
  return `M${points.join(' L')} Z`
}

/**
 * The app icon is the mark in ink on a sand tile. `web` and `maskable` are opaque
 * squares the platform crops (Apple Touch, Android); `tile` is the squircle filling the image,
 * transparent outside it; `desktop` puts the squircle on the macOS grid with a soft shadow. The
 * pill carries the mark's weight on its left, so on a tile the mark sits a little right of center.
 */
export function appArtwork(
  source: string,
  adapter: ImageAdapter,
  kind: 'web' | 'maskable' | 'tile' | 'desktop',
  options: { micro?: boolean } = {}
) {
  const svg = adapter.createSvg().size(1024, 1024).viewbox(0, 0, 1024, 1024)
  const inset = kind === 'desktop' ? brand.tileInset : 0
  const body = 1024 - inset * 2
  if (kind === 'web' || kind === 'maskable') {
    svg.rect(1024, 1024).fill(brand.background)
  } else {
    if (kind === 'desktop') {
      const { offsetY, blur, opacity } = brand.shadow
      svg.svg(
        `<defs><filter id="onnich-shadow" x="-10%" y="-10%" width="120%" height="120%">` +
          `<feGaussianBlur stdDeviation="${blur}"/></filter></defs>` +
          `<path d="${squircle(body, inset, inset + offsetY)}" fill="#000" opacity="${opacity}" ` +
          `filter="url(#onnich-shadow)"/>`
      )
    }
    svg
      .path(squircle(body, inset, inset))
      .fill(brand.background)
      .attr('data-part', 'body')
  }
  const share =
    (options.micro ? brand.microGlyph : brand.glyph) *
    (kind === 'maskable' ? brand.maskableScale : 1)
  const size = body * share
  const shift = options.micro ? 0 : size * brand.opticalShift
  const mark = stringToSVG(source, adapter).attr('fill', brand.foreground)
  svg.add(mark.size(size, size).move(inset + (body - size) / 2 + shift, inset + (body - size) / 2))
  return svg.svg()
}

const BIMI_SIZE = 256

/**
 * The mark for BIMI, the logo mail apps show beside the domain's messages: SVG Tiny Portable/Secure,
 * which has no nested images, clipping, references, or arcs, so the mark's own shapes are copied
 * onto the sand square at the tile's proportions, well inside the circle most apps crop it to.
 */
export function bimiArtwork(source: string, adapter: ImageAdapter): string {
  const mark = stringToSVG(source, adapter)
  const [, , width = 48] = String(mark.attr('viewBox')).split(/\s+/).map(Number)
  const size = BIMI_SIZE * brand.glyph
  const scale = size / width
  const offset = (BIMI_SIZE - size) / 2
  const shapes = mark.children().map((child) => child.svg())
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" version="1.2" baseProfile="tiny-ps" viewBox="0 0 ${BIMI_SIZE} ${BIMI_SIZE}">`,
    '<title>Onnich</title>',
    `<rect width="${BIMI_SIZE}" height="${BIMI_SIZE}" fill="${brand.background}"/>`,
    `<g fill="${brand.foreground}" transform="translate(${offset + size * brand.opticalShift} ${offset}) scale(${scale.toFixed(4)})">`,
    ...shapes,
    '</g>',
    '</svg>',
    ''
  ].join('\n')
}

/** The plain mark, white on nothing at 512px and sized as on the maskable tile, for themed icons. */
export function monochromeArtwork(source: string, adapter: ImageAdapter): string {
  const svg = adapter.createSvg().size(512, 512).viewbox(0, 0, 512, 512)
  const size = 512 * brand.glyph * brand.maskableScale
  const mark = stringToSVG(source, adapter).attr('fill', brand.monoLight)
  svg.add(mark.size(size, size).move((512 - size) / 2, (512 - size) / 2))
  return svg.svg()
}
