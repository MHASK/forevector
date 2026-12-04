import { afterAll, beforeAll, describe, expect, test } from 'bun:test'

import { Window } from 'happy-dom'

import { asDouble } from '@open-pencil/test-support/doubles'

import {
  CAPTURE_MARKER,
  captureFromClipboard,
  isCaptureMarkup,
  readCaptureMeta
} from '@/app/forevector/capture/clipboard'

const META = {
  v: 1,
  url: 'https://shop.example/catalog/',
  title: 'Catalog',
  scope: 'element',
  width: 348,
  height: 314
}

/** A capture as the extension writes it (`packages/chrome-capture/src/format.ts`). */
function capture(meta: unknown = META): string {
  const content = JSON.stringify(meta).replaceAll('"', '&quot;')
  return (
    `${CAPTURE_MARKER}<!doctype html><html><head><meta charset="utf-8">` +
    `<meta name="tomadora-capture" content="${content}"><base href="https://shop.example/catalog/">` +
    '</head><body style="margin: 0px"><section id="card" style="width: 300px">Card</section></body></html>'
  )
}

const original = globalThis.DOMParser
beforeAll(() => {
  globalThis.DOMParser = asDouble<typeof DOMParser>(new Window().DOMParser)
})
afterAll(() => {
  globalThis.DOMParser = original
})

describe('captureFromClipboard', () => {
  test('reads a capture from the text, as the desktop app gets it', () => {
    const found = captureFromClipboard({ html: '', text: capture() })
    expect(found?.markup).toBe(capture())
    expect(found?.meta).toEqual(META)
  })

  test('prefers the text to HTML a browser rewrote on the way', () => {
    const rewritten = `<meta charset="utf-8">${CAPTURE_MARKER}<section>Card</section>`
    expect(captureFromClipboard({ html: rewritten, text: capture() })?.markup).toBe(capture())
  })

  test('falls back to HTML that still carries the marker', () => {
    const wrapped = `<html><body>${capture()}</body></html>`
    expect(captureFromClipboard({ html: wrapped, text: 'Card' })?.markup).toBe(wrapped)
  })

  test('finds none in other copies', () => {
    expect(captureFromClipboard({ html: '<p>Hello</p>', text: 'Hello' })).toBeNull()
    expect(captureFromClipboard({ html: '', text: `see ${CAPTURE_MARKER}` })).toBeNull()
  })

  test('keeps a capture whose description is missing or malformed, without one', () => {
    expect(readCaptureMeta(capture({ ...META, v: 2 }))).toBeNull()
    expect(readCaptureMeta(capture({ ...META, width: -1 }))).toBeNull()
    expect(captureFromClipboard({ html: '', text: capture({ nope: true }) })?.meta).toBeNull()
  })

  test('isCaptureMarkup looks only at the start', () => {
    expect(isCaptureMarkup(`  \n${capture()}`)).toBe(true)
    expect(isCaptureMarkup(`<p>${CAPTURE_MARKER}</p>`)).toBe(false)
  })
})
