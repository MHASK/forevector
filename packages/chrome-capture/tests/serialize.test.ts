import { describe, expect, test } from 'bun:test'

import { Window } from 'happy-dom'

import { asDouble } from '@open-pencil/test-support/doubles'

import { CaptureTooLargeError, captureElement, capturePage } from '../src/capture/serialize'
import { CAPTURE_MARKER, CAPTURE_META_NAME, MAX_CAPTURE_BYTES } from '../src/format'

function page(body: string, head = ''): Document {
  const window = new Window({ url: 'https://shop.example/catalog/' })
  window.document.write(`<!doctype html><html><head>${head}</head><body>${body}</body></html>`)
  return asDouble<Document>(window.document)
}

function metaOf(markup: string): unknown {
  const window = new Window()
  const parsed = new window.DOMParser().parseFromString(markup, 'text/html')
  const content = parsed.querySelector(`meta[name="${CAPTURE_META_NAME}"]`)?.getAttribute('content')
  return content ? JSON.parse(content) : null
}

describe('capturePage', () => {
  test('starts with the marker and describes where it came from', () => {
    const document = page('<h1>Spring sale</h1>', '<title>Catalog</title>')
    const { markup, meta } = capturePage(document)

    expect(markup.startsWith(CAPTURE_MARKER)).toBe(true)
    expect(meta).toMatchObject({ v: 1, url: 'https://shop.example/catalog/', scope: 'page' })
    expect(metaOf(markup)).toEqual(structuredClone(meta))
    expect(markup).toContain('<base href="https://shop.example/catalog/">')
    expect(markup).toContain('<title>Catalog</title>')
    expect(markup).toContain('Spring sale')
  })

  test('writes computed styles inline, so no stylesheet is needed', () => {
    const document = page('<p class="lead">Hello</p>', '<style>.lead { color: red }</style>')
    const { markup } = capturePage(document)

    expect(markup).toMatch(/<p class="lead" style="[^"]*color: red/)
    expect(markup).not.toContain('<style>.lead')
  })

  test('leaves out scripts, hidden elements and event handlers', () => {
    const document = page(
      '<button onclick="steal()">Buy</button><script>steal()</script><noscript>no</noscript>' +
        '<div style="display: none">secret</div><template><b>t</b></template>'
    )
    const { markup } = capturePage(document)

    expect(markup).toContain('Buy')
    expect(markup).not.toContain('steal')
    expect(markup).not.toContain('onclick')
    expect(markup).not.toContain('secret')
    expect(markup).not.toContain('<noscript')
    expect(markup).not.toContain('<template')
  })

  test('shows what fields hold, but never a password', () => {
    const document = page(
      '<input id="q" value=""><input id="pw" type="password"><input type="checkbox" id="c">' +
        '<textarea id="t"></textarea>'
    )
    const field = document.getElementById('q') as HTMLInputElement
    field.value = 'red shoes'
    ;(document.getElementById('pw') as HTMLInputElement).value = 'hunter2'
    ;(document.getElementById('c') as HTMLInputElement).checked = true
    ;(document.getElementById('t') as HTMLTextAreaElement).value = 'a <note>'
    const { markup } = capturePage(document)

    expect(markup).toContain('value="red shoes"')
    expect(markup).not.toContain('hunter2')
    expect(markup).toMatch(/<input type="checkbox" id="c" checked/)
    expect(markup).toContain('a &lt;note&gt;</textarea>')
  })

  test('gives links and pictures their full addresses', () => {
    const document = page(
      // eslint-disable-next-line no-script-url -- A link the capture must drop; never executed.
      '<a href="../help">Help</a><a href="javascript:steal()">x</a><img src="/img/shoe.png" alt="Shoe">'
    )
    const { markup } = capturePage(document)

    expect(markup).toContain('href="https://shop.example/help"')
    // eslint-disable-next-line no-script-url -- What the capture must leave out; never executed.
    expect(markup).not.toContain('javascript:')
    expect(markup).toContain('src="https://shop.example/img/shoe.png"')
    expect(markup).toContain('alt="Shoe"')
  })

  test('keeps an inline SVG with its shapes, without its scripts or handlers', () => {
    const document = page(
      '<svg viewBox="0 0 10 10" width="10" height="10"><circle cx="5" cy="5" r="4" fill="red" onload="x()"/><script>x()</script></svg>'
    )
    const { markup } = capturePage(document)

    expect(markup).toContain('<circle cx="5" cy="5" r="4" fill="red"')
    expect(markup).not.toContain('onload')
    expect(markup).not.toContain('x()')
  })

  test('refuses a page past the limit rather than cutting it short', () => {
    const document = page(`<p>${'word '.repeat(5000)}</p>`)
    expect(() => capturePage(document, { maxBytes: 4000 })).toThrow(CaptureTooLargeError)
    expect(MAX_CAPTURE_BYTES).toBe(15 * 1024 * 1024)
  })

  test('removes what it read the defaults from', () => {
    const document = page('<p>Hi</p>')
    capturePage(document)
    expect(document.querySelectorAll('iframe')).toHaveLength(0)
  })
})

describe('captureElement', () => {
  test('captures one element, loose at the top left of its own page', () => {
    const document = page(
      '<header>Nav</header><section id="card" style="position: absolute; top: 40px; margin: 12px">Card</section>'
    )
    const card = document.getElementById('card')
    if (!card) throw new Error('no card')
    const { markup, meta } = captureElement(card)

    expect(meta.scope).toBe('element')
    expect(markup).toContain('Card')
    expect(markup).not.toContain('Nav')
    expect(markup).toContain('<body style="margin: 0px"><section id="card"')
    expect(markup).toMatch(/position: relative; inset: auto; top: auto/)
  })
})
