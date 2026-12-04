import { describe, expect, test } from 'bun:test'

import { FigmaAPI } from '@open-pencil/core/figma-api'
import { SceneGraph } from '@open-pencil/scene-graph'
import { registerTestFont } from '@open-pencil/test-support/fonts/bundled'

import { applyStyle, listStyles } from '#core/tools/styles'

/** A document with a text style, a paint style, a text layer, and a rectangle. */
async function setup() {
  await registerTestFont('Inter')
  const figma = new FigmaAPI(new SceneGraph())
  await figma.loadFontAsync({ family: 'Inter', style: 'Regular' })
  const heading = figma.createTextStyle()
  heading.name = 'type/heading'
  heading.fontSize = 40
  const brand = figma.createPaintStyle()
  brand.name = 'color/brand'
  brand.paints = [{ type: 'SOLID', color: { r: 0.4, g: 0.2, b: 0.1 } }]
  const text = figma.createText()
  text.characters = 'Hello'
  const rect = figma.createRectangle()
  return { figma, heading, brand, text, rect }
}

describe('list_styles', () => {
  test('names each style, of one type or by part of its name', async () => {
    const { figma, heading, brand } = await setup()
    const all = (await listStyles.execute(figma, {})) as { styles: { id: string }[] }
    expect(all.styles.map((style) => style.id).sort()).toEqual([heading.id, brand.id].sort())
    expect(await listStyles.execute(figma, { type: 'TEXT' })).toMatchObject({
      count: 1,
      styles: [{ id: heading.id, name: 'type/heading', type: 'TEXT', fontSize: 40 }]
    })
    expect(await listStyles.execute(figma, { name: 'BRAND' })).toMatchObject({
      count: 1,
      styles: [{ id: brand.id }]
    })
  })
})

describe('apply_style', () => {
  test('puts layers on a style by name or id, and skips layers it does not go on', async () => {
    const { figma, heading, brand, text, rect } = await setup()
    expect(
      await applyStyle.execute(figma, { ids: [text.id, rect.id], style: 'type/heading' })
    ).toEqual({
      style: { id: heading.id, name: 'type/heading', type: 'TEXT' },
      applied: [text.id],
      skipped: [{ id: rect.id, reason: 'TEXT styles do not go on this layer' }]
    })
    expect(text.textStyleId).toBe(heading.id)
    expect(text.fontSize).toBe(40)

    await applyStyle.execute(figma, { ids: [rect.id], style: brand.id, target: 'stroke' })
    expect(rect.strokeStyleId).toBe(brand.id)
    await applyStyle.execute(figma, { ids: [rect.id], style: 'Color/Brand' })
    expect(rect.fillStyleId).toBe(brand.id)
  })

  test('takes a style off with an empty style and its type, and names a missing style', async () => {
    const { figma, text } = await setup()
    await applyStyle.execute(figma, { ids: [text.id], style: 'type/heading' })
    expect(await applyStyle.execute(figma, { ids: [text.id], style: '', type: 'TEXT' })).toEqual({
      style: null,
      applied: [text.id]
    })
    expect(text.textStyleId).toBe('')
    expect(await applyStyle.execute(figma, { ids: [text.id], style: 'nope' })).toEqual({
      error: 'No style "nope". list_styles names the document\'s styles.'
    })
  })
})
