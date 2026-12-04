import { describe, expect, it } from 'bun:test'

import { parseHTMLDocument } from '#dom-css/import/markup'
import type { DesignNode } from '#dom-css/types'

describe('parseHTMLDocument', () => {
  it('parses HTML with inline styles', () => {
    const document = parseHTMLDocument(
      '<section class="card" style="width: 320px; color: rgb(17, 24, 39)">OpenPencil</section>'
    )
    const section = document.children[0]

    expect(section?.type).toBe('element')
    if (section?.type !== 'element') return
    expect(section.tagName).toBe('section')
    expect(section.attrs.class).toBe('card')
    expect(section.inlineStyle?.width).toBe('320px')
    expect(section.inlineStyle?.color).toBe('rgb(17, 24, 39)')
    expect(section.children[0]).toEqual({ type: 'text', text: 'OpenPencil' })
  })

  it('parses inline style values with embedded semicolons', () => {
    const document = parseHTMLDocument(
      '<section style="background-image: url(\'data:image/svg+xml;utf8,<svg></svg>\'); width: 320px">OpenPencil</section>'
    )
    const section = document.children[0]

    expect(section?.type).toBe('element')
    if (section?.type !== 'element') return
    expect(section.inlineStyle?.['background-image']).toBe(
      "url('data:image/svg+xml;utf8,<svg></svg>')"
    )
    expect(section.inlineStyle?.width).toBe('320px')
  })

  it('leaves out what draws nothing and whitespace between blocks', () => {
    const document = parseHTMLDocument(
      '<style>p { color: red }</style>\n<div>A</div>\n  <script>x()</script><div>B <b>bold</b></div>'
    )

    expect(
      document.children.map((child) => (child.type === 'element' ? child.tagName : child.text))
    ).toEqual(['div', 'div'])
    const second = document.children[1]
    expect(
      second?.type === 'element'
        ? second.children.map((c) => (c.type === 'text' ? c.text : c.tagName))
        : []
    ).toEqual(['B ', 'b'])
  })
  it('keeps the case of SVG names, which SVG needs, and lowercases HTML ones', () => {
    const document = parseHTMLDocument(
      '<DIV><svg viewBox="0 0 1 1"><clipPath id="c"><rect/></clipPath><linearGradient id="g"/></svg></DIV>'
    )
    const [div] = document.children
    const tags = (node: DesignNode): string[] =>
      node.type === 'element' ? [node.tagName, ...node.children.flatMap(tags)] : []

    expect(tags(div)).toEqual(['div', 'svg', 'clipPath', 'rect', 'linearGradient'])
  })

  it("keeps the body's attributes, which a fragment parse drops, as the parser reads them", () => {
    const document = parseHTMLDocument(
      '<!doctype html><html><head></head><body class="theme-dark" data-mode=compact data-note="a &amp; b > c" hidden><p>Hi</p></body></html>'
    )

    expect(document.bodyAttributes).toEqual({
      class: 'theme-dark',
      'data-mode': 'compact',
      'data-note': 'a & b > c',
      hidden: ''
    })
    expect(
      document.children.map((child) => (child.type === 'element' ? child.tagName : child.text))
    ).toEqual(['p'])
  })

  it('gives a fragment without a body no body attributes', () => {
    expect(parseHTMLDocument('<p>Hi</p>')).not.toHaveProperty('bodyAttributes')
  })
})
