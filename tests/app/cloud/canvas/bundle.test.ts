import { describe, expect, test } from 'bun:test'

import { gzipSync, strToU8 } from 'fflate'

import {
  CanvasBundleError,
  canvasAssetName,
  isCanvasPath,
  packCanvasBundle,
  unpackCanvasBundle,
  type CanvasFolder
} from '@/app/cloud/canvas/bundle'
import { cloudCanvasLinkOf, cloudCanvasPath, cloudCanvasURL } from '@/app/cloud/canvas/link'

const logo = Uint8Array.from([137, 80, 78, 71, 1, 2, 3])
const folder: CanvasFolder = {
  texts: {
    'canvas.json': '{"v":3,"boards":{"hero.dc.html":{}}}\n',
    'hero.dc.html': '<!doctype html><x-dc><img src="assets/logo.png"></x-dc>',
    'brand.json': '{"name":"Acme"}',
    'tokens/core.json': '{"color":{}}'
  },
  assets: { 'assets/logo.png': logo, 'assets/copy.png': logo }
}

describe('canvas bundles', () => {
  test('unpack to the folder they were packed from', async () => {
    const packed = await packCanvasBundle(folder)
    expect(unpackCanvasBundle(packed.lean, packed.images)).toEqual(folder)
  })

  test('store each picture once, by its bytes', async () => {
    const packed = await packCanvasBundle(folder)
    expect(packed.images).toEqual([
      expect.objectContaining({ name: canvasAssetName('logo.png', logo), bytes: logo })
    ])
    expect(packed.images[0]?.name).toMatch(/^[0-9a-f]{40}\.png$/)
  })

  test('pack the same folder to the same bytes, whatever order its files came in', async () => {
    const reordered: CanvasFolder = {
      texts: Object.fromEntries(Object.entries(folder.texts).toReversed()),
      assets: Object.fromEntries(Object.entries(folder.assets).toReversed())
    }
    const [first, second] = await Promise.all([
      packCanvasBundle(folder),
      packCanvasBundle(reordered)
    ])
    expect(second.checksum).toBe(first.checksum)
  })

  test('keep every path inside the project', async () => {
    for (const path of ['../x.html', '/etc/passwd', 'a//b', './a', 'a\\b', ''])
      expect(isCanvasPath(path)).toBe(false)
    expect(isCanvasPath('tokens/$themes.json')).toBe(true)
    await expect(packCanvasBundle({ texts: { '../evil.html': '' }, assets: {} })).rejects.toThrow(
      CanvasBundleError
    )
    const escaping = gzipSync(
      strToU8(
        JSON.stringify({
          format: 'forevector-canvas',
          version: 1,
          texts: { '../evil.html': 'x' },
          assets: {}
        })
      )
    )
    expect(() => unpackCanvasBundle(escaping, [])).toThrow(CanvasBundleError)
  })

  test('refuse what is not a bundle, or one missing its pictures', async () => {
    expect(() => unpackCanvasBundle(strToU8('PK not a bundle'), [])).toThrow(CanvasBundleError)
    const packed = await packCanvasBundle(folder)
    expect(() => unpackCanvasBundle(packed.lean, [])).toThrow(/missing assets\//)
  })
})

describe('canvas links', () => {
  const documentId = '6f9619ff-8b86-4d11-b42d-00c04fc964ff'

  test('name the server by address and the canvas by ID', () => {
    const link = { server: 'https://design.example.test', documentId }
    expect(cloudCanvasPath(link)).toBe(
      `/canvas?server=https%3A%2F%2Fdesign.example.test&cloud=${documentId}`
    )
    expect(cloudCanvasURL(link, 'http://localhost:1420')).toBe(
      `http://localhost:1420${cloudCanvasPath(link)}`
    )
    expect(cloudCanvasLinkOf({ server: link.server, cloud: documentId })).toEqual(link)
  })

  test('read nothing from a query that names no canvas', () => {
    expect(cloudCanvasLinkOf({})).toBeNull()
    expect(cloudCanvasLinkOf({ server: 'https://a.test', cloud: 'not-an-id' })).toBeNull()
    expect(cloudCanvasLinkOf({ src: 'https://a.test/project/' })).toBeNull()
  })
})
