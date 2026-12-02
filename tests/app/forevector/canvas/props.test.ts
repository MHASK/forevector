import { describe, expect, test } from 'bun:test'

import { Window } from 'happy-dom'

import { asDouble } from '@open-pencil/test-support/doubles'

import { withTokensLink } from '@/app/forevector/canvas/bind'
import { parseShadow, px, shadowCSS } from '@/app/forevector/canvas/props'

describe('parseShadow', () => {
  test('reads a computed shadow, color first', () => {
    expect(parseShadow('rgba(0, 0, 0, 0.25) 0px 4px 4px 0px')).toEqual({
      inset: false,
      x: 0,
      y: 4,
      blur: 4,
      spread: 0,
      color: '#00000040'
    })
  })

  test('reads the first of several authored shadows, inset and hex', () => {
    expect(parseShadow('inset 2px 3px 6px 1px #ff000080, 0 1px 2px red')).toEqual({
      inset: true,
      x: 2,
      y: 3,
      blur: 6,
      spread: 1,
      color: '#FF000080'
    })
  })

  test('has nothing for none', () => {
    expect(parseShadow('none')).toBeNull()
    expect(parseShadow('')).toBeNull()
  })

  test('writes back what it reads', () => {
    const shadow = parseShadow('rgba(0, 0, 0, 0.25) 0px 4px 4px 0px')
    expect(shadow && shadowCSS(shadow)).toBe('0px 4px 4px 0px #00000040')
  })
})

describe('px', () => {
  test('a bare number is px; words and lengths stay; empty clears', () => {
    expect(px('8')).toBe('8px')
    expect(px('1.5')).toBe('1.5px')
    expect(px('auto')).toBe('auto')
    expect(px('2rem')).toBe('2rem')
    expect(px('')).toBeNull()
  })
})

describe('withTokensLink', () => {
  globalThis.DOMParser = asDouble<typeof DOMParser>(new Window().DOMParser)
  const LINK = '<link rel="stylesheet" href="tokens/build/tokens.css">'

  test('links the stylesheet in a plain page’s head', () => {
    const out = withTokensLink(
      '<!doctype html><html><head><title>A</title></head><body></body></html>'
    )
    expect(out).toContain(`<title>A</title>${LINK}</head>`)
  })

  test('links it in the helmet of a design canvas page, making one if there is none', () => {
    const out = withTokensLink('<!doctype html><html><body><x-dc><div>x</div></x-dc></body></html>')
    expect(out).toContain(`<x-dc><helmet>${LINK}</helmet><div>x</div></x-dc>`)
  })

  test('leaves a page that links it already as it is', () => {
    const source = `<!doctype html><html><head>${LINK}</head><body></body></html>`
    expect(withTokensLink(source)).toBe(source)
  })
})
