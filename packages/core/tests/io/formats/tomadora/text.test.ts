import { describe, expect, test } from 'bun:test'

import { geometryBlob } from '#core-tests/helpers/tomadora'
import { create as createPRNG, int32, real53 } from 'lib0/prng'

import { GeometryCommand } from '@open-pencil/scene-graph/geometry'

import { JSONObject, printJSON } from '#core/io/formats/tomadora/json'
import {
  baseName,
  FolderNames,
  isTomadoraFolderName,
  resolveRef,
  safePath,
  slugOf
} from '#core/io/formats/tomadora/names'
import { blobToPathText, pathTextToBlob, shortestFloat32 } from '#core/io/formats/tomadora/paths'
import {
  decodeValue,
  encodePluginValue,
  encodeValue,
  type ValueSink
} from '#core/io/formats/tomadora/values'

function sink(): ValueSink {
  return { blobs: new Map() }
}

describe('.tomadora canonical JSON', () => {
  test('prints one property a line, small shapes and number lists inline', () => {
    const value = encodeValue(
      {
        visible: true,
        color: { a: 1, b: 0.3, g: 0.2, r: 0.1 },
        transform: { m02: 5, m00: 1, m01: 0, m10: 0, m11: 1, m12: -0 },
        dashes: [4, 2],
        empty: [],
        none: {},
        label: 'a "quoted" — line'
      },
      sink()
    )
    expect(printJSON(value)).toBe(
      [
        '{',
        '  "color": { "r": 0.1, "g": 0.2, "b": 0.3, "a": 1 },',
        '  "dashes": [4, 2],',
        '  "empty": [],',
        '  "label": "a \\"quoted\\" — line",',
        '  "none": {},',
        '  "transform": { "m00": 1, "m01": 0, "m02": 5, "m10": 0, "m11": 1, "m12": 0 },',
        '  "visible": true',
        '}',
        ''
      ].join('\n')
    )
  })

  test('keeps the order it is given, integer-like keys included', () => {
    const value = new JSONObject([
      ['10', 1],
      ['2', 2],
      ['b', null]
    ])
    expect(printJSON(value)).toBe('{\n  "10": 1,\n  "2": 2,\n  "b": null\n}\n')
  })
})

describe('.tomadora values', () => {
  test('wraps what JSON lacks and reads it back', () => {
    const values: unknown[] = [
      Infinity,
      -Infinity,
      Number.NaN,
      12345678901234567890n,
      new Map<unknown, unknown>([
        ['a', 1],
        [2, new Set([3])]
      ]),
      { $file: 'kept', nested: { $id: 1 } },
      new Uint8Array([1, 2, 3]),
      new Uint8Array(2048).fill(7)
    ]
    for (const value of values) {
      const blobs = sink()
      const json = JSON.parse(printJSON(encodeValue(value, blobs))) as unknown
      expect(decodeValue(json, blobs.blobs, null)).toEqual(value)
    }
  })

  test('holds plugin JSON as JSON only when it prints back the same', () => {
    expect(printJSON(encodePluginValue('{"b":1,"a":[1,2]}'))).toBe(
      '{\n  "$json": {\n    "b": 1,\n    "a": [1, 2]\n  }\n}\n'
    )
    expect(encodePluginValue('{ "b": 1 }')).toBe('{ "b": 1 }')
    expect(encodePluginValue('"text"')).toBe('"text"')
    expect(encodePluginValue('12')).toBe('12')
    expect(encodePluginValue('not json')).toBe('not json')
    const json = JSON.parse(printJSON(encodePluginValue('{"b":1,"a":[1,2]}'))) as unknown
    expect(decodeValue(json, new Map(), null)).toBe('{"b":1,"a":[1,2]}')
  })

  test('large bytes go to blobs by their SHA-256', () => {
    const blobs = sink()
    const bytes = new Uint8Array(1025).fill(1)
    const json = encodeValue(bytes, blobs)
    expect(printJSON(json)).toMatch(/^\{ "\$blob": "[0-9a-f]{64}" \}\n$/)
    expect([...blobs.blobs.values()]).toEqual([bytes])
    expect(printJSON(encodeValue(new Uint8Array(1024), sink()))).toContain('"$bytes"')
  })
})

describe('.tomadora geometry paths', () => {
  test('give the blob back byte for byte', () => {
    const blob = geometryBlob([
      [GeometryCommand.MOVE, 0.1, 1 / 3],
      [GeometryCommand.LINE, 1e-20, 3.4e38],
      [GeometryCommand.CLOSE]
    ])
    const text = blobToPathText(blob)
    expect(text).toBe('M0.1 0.33333334L1e-20 3.4e+38Z')
    expect(pathTextToBlob(text ?? '')).toEqual(blob)
  })

  test('random float32 coordinates print in their shortest exact form', () => {
    const prng = createPRNG(7)
    const view = new DataView(new ArrayBuffer(4))
    for (let i = 0; i < 20_000; i++) {
      view.setInt32(0, int32(prng, -0x7f7fffff, 0x7f7fffff))
      const value = view.getFloat32(0)
      if (!Number.isFinite(value) || Object.is(value, -0)) continue
      const text = shortestFloat32(value)
      expect(Math.fround(Number(text))).toBe(value)
      const scaled = Math.fround((real53(prng) - 0.5) * 4000)
      expect(Math.fround(Number(shortestFloat32(scaled)))).toBe(scaled)
    }
  })

  test('stay bytes when text would not give them back', () => {
    expect(blobToPathText(geometryBlob([[GeometryCommand.MOVE, -0, 1]]))).toBeNull()
    expect(blobToPathText(geometryBlob([[GeometryCommand.MOVE, Infinity, 1]]))).toBeNull()
    expect(blobToPathText(new Uint8Array([9]))).toBeNull()
    expect(blobToPathText(new Uint8Array([GeometryCommand.LINE, 0, 0]))).toBeNull()
    expect(pathTextToBlob('M0')).toBeNull()
    expect(pathTextToBlob('X1 2')).toBeNull()
  })
})

describe('.tomadora names', () => {
  test('slug the layer name in ASCII words', () => {
    expect(slugOf('Hero · Dark (v2)')).toBe('hero-dark-v2')
    expect(slugOf('Crème brûlée')).toBe('creme-brulee')
    expect(slugOf('日本語')).toBe('')
    expect(slugOf('a'.repeat(80))).toHaveLength(40)
    expect(baseName('日本語', '12:34', 'FRAME')).toBe('frame_12-34')
    expect(baseName('Home', '../..', 'FRAME')).toBe('home_---')
    expect(baseName('x'.repeat(300), 'I1:2;3:4', 'FRAME').length).toBeLessThanOrEqual(100)
  })

  test('number names that differ only in case', () => {
    const names = new FolderNames()
    expect(names.claim('home_1-2', '.json')).toBe('home_1-2.json')
    expect(names.claim('Home_1-2', '.json')).toBe('Home_1-2-2.json')
    expect(names.claim('home_1-2', '.json')).toBe('home_1-2-3.json')
    expect(names.claim('home_1-2')).toBe('home_1-2')
  })

  test('know a Tomadora folder by its name', () => {
    expect(isTomadoraFolderName('Checkout.tomadora')).toBe(true)
    expect(isTomadoraFolderName('designs/Checkout.TOMADORA/')).toBe(true)
    expect(isTomadoraFolderName('C:\\work\\Checkout.tomadora\\')).toBe(true)
    expect(isTomadoraFolderName('Checkout.tomadora.fig')).toBe(false)
    expect(isTomadoraFolderName('tomadora')).toBe(false)
  })

  test('keep every path inside the folder', () => {
    for (const path of [
      '../outside.json',
      'pages/../../x.json',
      '/etc/passwd',
      'C:/x.json',
      'pages\\x.json',
      'pages//x.json',
      './x.json',
      '.git/config',
      'pages/.GIT/hooks/pre-commit',
      '',
      'a\0b'
    ]) {
      expect(() => safePath(path)).toThrow(expect.objectContaining({ code: 'unsafe-path' }))
    }
    expect(safePath('pages/home_1-2/page.json')).toBe('pages/home_1-2/page.json')
    expect(resolveRef('pages/home_1-2/page.json', 'hero_1-3.json')).toBe(
      'pages/home_1-2/hero_1-3.json'
    )
    expect(() => resolveRef('pages/home_1-2/page.json', '../../../x.json')).toThrow()
  })
})
