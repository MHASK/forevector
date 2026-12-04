import type { Canvas, Paragraph } from '@open-pencil/canvaskit'
import { faceLoadKey } from '@open-pencil/scene-graph/font-style'
import { detectTextDirection } from '@open-pencil/scene-graph/text/direction'

import type { SkiaRenderer } from '#core/canvas/renderer/skia'
import { drawEmojiAt } from '#core/canvas/text/emoji'
import { DEFAULT_FONT_FAMILY, SECTION_TITLE_FONT_FAMILY } from '#core/constants'
import { ELLIPSIS } from '#core/text/ellipsis'
import { mayHoldEmoji } from '#core/text/emoji'
import { makeParagraphBuilder } from '#core/text/font/collection'
import { resolveParagraphFontFamilies } from '#core/text/font/families'

/*
 * Forevector: the text of cursor labels and chat bubbles, shaped as other canvas labels are
 * (fallback fonts, right-to-left names), with what those lack: letter spacing for the hairline
 * tags, and more than one line for a chat message. A handful of cursors are on screen at once, so
 * a small cache per renderer keeps their paragraphs between frames.
 */

export interface PresenceTextStyle {
  readonly size: number
  readonly weight: number
  readonly color: Float32Array
  readonly letterSpacing?: number
  readonly lineHeight?: number
  readonly maxWidth: number
  readonly maxLines?: number
}

/** A shaped text, borrowed for one frame: never delete or keep it. */
export interface PresenceText {
  readonly paragraph: Paragraph
  readonly width: number
  readonly height: number
  /** The last line's right end, where a typing caret goes. */
  readonly lastLineEnd: number
  readonly lastLineTop: number
  /** Emoji in it, which the paragraph leaves as blank squares, and where they go. */
  readonly emoji: readonly PlacedEmoji[]
  readonly size: number
}

interface PlacedEmoji {
  readonly text: string
  readonly x: number
  readonly baseline: number
}

const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}]|\u20E3/u
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/** Where the paragraph laid out each emoji of `text`: its left edge and its line's baseline. */
function placeEmoji(r: SkiaRenderer, paragraph: Paragraph, text: string): PlacedEmoji[] {
  if (!mayHoldEmoji(text)) return []
  const lines = paragraph.getLineMetrics()
  const placed: PlacedEmoji[] = []
  for (const { segment, index } of graphemes.segment(text)) {
    if (!EMOJI.test(segment)) continue
    const boxes = paragraph.getRectsForRange(
      index,
      index + segment.length,
      r.ck.RectHeightStyle.Tight,
      r.ck.RectWidthStyle.Tight
    )
    // Cut off by the last line's ellipsis.
    if (boxes.length === 0) continue
    const box = boxes[0]
    const line = lines.find((entry) => index >= entry.startIndex && index < entry.endIndex)
    if (!line) continue
    placed.push({ text: segment, x: box.rect[0], baseline: line.baseline })
  }
  return placed
}

/** Draws shaped text with its top-left corner at `x`, `y`, emoji included. */
export function drawPresenceText(
  r: SkiaRenderer,
  canvas: Canvas,
  shaped: PresenceText,
  x: number,
  y: number
): void {
  canvas.drawParagraph(shaped.paragraph, x, y)
  for (const emoji of shaped.emoji) {
    drawEmojiAt(r, canvas, emoji.text, x + emoji.x, y + emoji.baseline, shaped.size)
  }
}

const MAX_ENTRIES = 96

interface Cache {
  generation: number
  provider: unknown
  entries: Map<string, PresenceText>
}

const caches = new WeakMap<SkiaRenderer, Cache>()

function families(weight: number): string[] {
  const resolved = resolveParagraphFontFamilies(DEFAULT_FONT_FAMILY, {
    weight,
    italic: false,
    style: faceLoadKey(weight)
  })
  return weight >= 600 ? [SECTION_TITLE_FONT_FAMILY, ...resolved] : resolved
}

function cacheOf(r: SkiaRenderer): Cache {
  let cache = caches.get(r)
  if (!cache || cache.generation !== r.fontGeneration || cache.provider !== r.fontProvider) {
    for (const entry of cache?.entries.values() ?? []) entry.paragraph.delete()
    cache = { generation: r.fontGeneration, provider: r.fontProvider, entries: new Map() }
    caches.set(r, cache)
  }
  return cache
}

/** `text` shaped in `style`, or null before the canvas has its fonts. */
export function presenceText(
  r: SkiaRenderer,
  text: string,
  style: PresenceTextStyle
): PresenceText | null {
  const provider = r.fontProvider
  if (!provider || !text) return null
  const cache = cacheOf(r)
  const { color } = style
  const key = [
    style.size,
    style.weight,
    style.letterSpacing ?? 0,
    style.lineHeight ?? 0,
    style.maxWidth,
    style.maxLines ?? 1,
    `${color[0]},${color[1]},${color[2]},${color[3]}`,
    text
  ].join('\0')
  const cached = cache.entries.get(key)
  if (cached) {
    cache.entries.delete(key)
    cache.entries.set(key, cached)
    return cached
  }
  const ck = r.ck
  const paragraphStyle = new ck.ParagraphStyle({
    maxLines: style.maxLines ?? 1,
    ellipsis: ELLIPSIS,
    textDirection:
      detectTextDirection(text) === 'RTL' ? ck.TextDirection.RTL : ck.TextDirection.LTR,
    textAlign: ck.TextAlign.Left,
    textStyle: {
      color,
      fontFamilies: families(style.weight),
      fontSize: style.size,
      fontStyle: { weight: { value: style.weight } },
      letterSpacing: style.letterSpacing ?? 0,
      ...(style.lineHeight ? { heightMultiplier: style.lineHeight / style.size } : {})
    }
  })
  const builder = makeParagraphBuilder(ck, paragraphStyle, provider)
  let paragraph: Paragraph
  try {
    builder.addText(text)
    paragraph = builder.build()
  } finally {
    builder.delete()
  }
  paragraph.layout(Math.max(1, style.maxWidth))
  const lines = paragraph.getLineMetrics()
  const last = lines.at(-1)
  const entry: PresenceText = {
    paragraph,
    width: Math.min(Math.ceil(paragraph.getLongestLine()), style.maxWidth),
    height: paragraph.getHeight(),
    lastLineEnd: last ? last.left + last.width : 0,
    lastLineTop: last ? last.baseline - last.ascent : 0,
    emoji: placeEmoji(r, paragraph, text),
    size: style.size
  }
  cache.entries.set(key, entry)
  while (cache.entries.size > MAX_ENTRIES) {
    const [oldest] = cache.entries.keys()
    const evicted = cache.entries.get(oldest)
    cache.entries.delete(oldest)
    evicted?.paragraph.delete()
  }
  return entry
}
