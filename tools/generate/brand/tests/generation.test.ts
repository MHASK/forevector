import { describe, expect, test } from 'bun:test'

import { checkBrandAssets } from '#brand/check'
import { repositoryRoot, webFiles } from '#brand/config'
import { generateDesktop } from '#brand/desktop'
import { canonicalIcns, icoSizes, validateFiles, validateMaskable } from '#brand/validate'
import { generateWeb } from '#brand/web'
import { stringToSvg as stringToSVG } from '@realfavicongenerator/generate-favicon'
import { getNodeImageAdapter } from '@realfavicongenerator/image-adapter-node'
import sharp from 'sharp'

const files = await generateWeb(repositoryRoot)

function file(name: string): Buffer {
  const bytes = files.get(name)
  if (!bytes) throw new Error(`Missing ${name}`)
  return bytes
}

describe('brand generation', () => {
  test('produces the web and docs contract, without taking ownership of the PWA manifest', async () => {
    await validateFiles(files, 'web')
    await validateFiles(files, 'docs')
    for (const name of webFiles) expect(files.has(name)).toBe(true)
    expect([...files.keys()].some((name) => name.endsWith('.webmanifest'))).toBe(false)
    expect(icoSizes(file('favicon.ico')).sort((a, b) => a - b)).toEqual([16, 32, 48])
  })

  // Forevector: the mark is the Tomadora dino rising from the bottom of a cream squircle
  // (assets/brand/mark.svg); monochrome keeps only the squircle.
  test('keeps monochrome to the badge and renders the micro master at 16px', async () => {
    const mono = await sharp(file('brand/mark-mono.svg'))
      .resize(256, 256)
      .ensureAlpha()
      .raw()
      .toBuffer()
    expect(mono[(150 * 256 + 128) * 4 + 3]).toBe(255)
    expect(mono[(40 * 256 + 60) * 4 + 3]).toBe(255)
    expect(mono[(2 * 256 + 2) * 4 + 3]).toBe(0)
    const micro = await sharp(file('brand/mark-micro.svg')).ensureAlpha().raw().toBuffer()
    expect(micro[(9 * 16 + 8) * 4 + 3]).toBe(255)
    expect(micro[0 * 4 + 3]).toBe(0)
    expect(micro.length).toBe(16 * 16 * 4)
  })

  test('draws the dino over the badge in both themes and sizes', async () => {
    // A point on the snout and one on the hat, in each master's own crop.
    const art = {
      mark: { snout: [183, 163], hat: [53, 63] },
      'mark-micro': { snout: [190, 169], hat: [42, 54] }
    } as const
    for (const name of ['mark', 'mark-micro'] as const) {
      for (const suffix of ['', '-dark']) {
        const pixels = await sharp(file(`brand/${name}${suffix}.svg`), { density: 1152 })
          .resize(256, 256)
          .ensureAlpha()
          .raw()
          .toBuffer()
        const badge = suffix ? [245, 223, 195, 255] : [255, 241, 222, 255]
        const at = (x: number, y: number) => [
          ...pixels.subarray((y * 256 + x) * 4, (y * 256 + x) * 4 + 4)
        ]
        expect(at(220, 30)).toEqual(badge)
        const [sx, sy] = art[name].snout
        const [hx, hy] = art[name].hat
        expect(at(sx, sy)).toEqual([242, 90, 60, 255])
        expect(at(hx, hy).slice(0, 3)).toEqual([242, expect.any(Number), 60])
        // The squircle's corner stays clear, and the dino runs off its bottom edge.
        expect(at(2, 2)[3]).toBe(0)
        expect(at(128, 255)).not.toEqual(badge)
      }
    }
  })

  test('keeps dark-mode favicon styling and separates light/dark UI artwork', () => {
    expect(file('brand/favicon.svg').toString()).toContain('prefers-color-scheme: dark')
    expect(file('brand/mark-dark.svg').equals(file('brand/mark.svg'))).toBe(false)
    expect(file('brand/mark-micro-dark.svg').equals(file('brand/mark-micro.svg'))).toBe(false)
  })

  test('keeps monochrome artwork flat rather than retaining the decorative grid', async () => {
    for (const suffix of ['', '-dark']) {
      const pixels = await sharp(file(`brand/mark-mono${suffix}.svg`))
        .ensureAlpha()
        .raw()
        .toBuffer()
      const colors = new Set<string>()
      for (let offset = 0; offset < pixels.length; offset += 4) {
        if (pixels[offset + 3] === 255)
          colors.add(pixels.subarray(offset, offset + 3).toString('hex'))
      }
      expect(colors.size).toBeGreaterThan(0)
      const expected = Buffer.from(suffix ? 'ffffff' : '1e1e1e', 'hex')
      for (const color of colors) {
        // Overlapping antialiased edges can round a channel down by one.
        expect(
          Buffer.from(color, 'hex').every((channel, i) => Math.abs(channel - expected[i]) <= 1)
        ).toBe(true)
      }
    }
  })

  test('shares the cream badge across profile and any-purpose PWA assets', async () => {
    for (const [name, size] of [
      ['brand/app-icon-1024.png', 1024],
      ['brand/favicon-96x96.png', 96],
      ['brand/pwa-192.png', 192],
      ['brand/pwa-512.png', 512]
    ] as const) {
      const { data, info } = await sharp(file(name))
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })
      expect([info.width, info.height]).toEqual([size, size])
      expect(data[3]).toBe(0)
      // No desktop-style inset: the badge reaches the midpoint of each side edge and the top; the
      // dino stands on the bottom one.
      for (const [x, y] of [
        [size / 2, 0],
        [0, size / 2],
        [size - 1, size / 2]
      ]) {
        const edge = (y * size + x) * 4
        expect([...data.subarray(edge, edge + 4)]).toEqual([255, 241, 222, 255])
      }
      const bottom = ((size - 1) * size + size / 2) * 4
      expect([...data.subarray(bottom, bottom + 4)]).not.toEqual([255, 241, 222, 255])
      const offset = (Math.round((size * 80) / 1024) * size + size / 2) * 4
      expect([...data.subarray(offset, offset + 4)]).toEqual([255, 241, 222, 255])
    }
    const svg = await sharp(file('brand/app-icon.svg')).ensureAlpha().raw().toBuffer()
    const png = await sharp(file('brand/app-icon-1024.png')).ensureAlpha().raw().toBuffer()
    expect(svg.equals(png)).toBe(true)
  })

  test('makes a BIMI logo in SVG Tiny Portable/Secure that a circular crop keeps whole', async () => {
    const adapter = await getNodeImageAdapter()
    const svg = stringToSVG(file('brand/bimi.svg').toString('utf8'), adapter)
    expect(String(svg.attr('version'))).toBe('1.2')
    expect(svg.attr('baseProfile')).toBe('tiny-ps')
    // The profile forbids placing the root.
    expect(svg.node.hasAttribute('x') || svg.node.hasAttribute('y')).toBe(false)
    expect(svg.findOne('title')?.node.textContent).toBe('Tomadora')
    // The profile has no patterns, clipping, references, scripts, or images, and no arcs in paths.
    expect(svg.find('pattern, clipPath, mask, filter, use, image, script, style, a')).toHaveLength(
      0
    )
    for (const path of svg.find('path')) expect(String(path.attr('d'))).not.toMatch(/[Aa]/)

    // Mail apps crop the logo to a circle: everything outside it is the red-orange background.
    const size = 256
    const pixels = await sharp(file('brand/bimi.svg')).resize(size, size).raw().toBuffer()
    const channels = pixels.length / (size * size)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) < (size / 2) * 0.9) continue
        const at = (y * size + x) * channels
        expect([pixels[at], pixels[at + 1], pixels[at + 2]]).toEqual([0xf1, 0x5a, 0x3b])
      }
    }
  })

  test('rejects a transparent maskable icon', async () => {
    await expect(
      validateMaskable(await sharp(file('brand/mark.svg')).resize(512).png().toBuffer())
    ).rejects.toThrow('opaque')
  })

  test('rejects missing and wrong-size output', async () => {
    const missing = new Map(files)
    missing.delete('favicon.ico')
    await expect(validateFiles(missing, 'docs')).rejects.toThrow('Missing brand output')
    const wrong = new Map(files)
    wrong.set('apple-touch-icon.png', file('brand/pwa-512.png'))
    await expect(validateFiles(wrong, 'docs')).rejects.toThrow('apple-touch-icon.png')
  })

  test('validates native icon and StoreLogo dimensions', async () => {
    const desktop = await generateDesktop(repositoryRoot)
    await validateFiles(desktop, 'desktop')
    for (const name of ['icon.png', 'StoreLogo.png']) {
      const wrong = new Map(desktop)
      wrong.set(name, await sharp(file('brand/app-icon.svg')).resize(64, 64).png().toBuffer())
      await expect(validateFiles(wrong, 'desktop')).rejects.toThrow(name)
    }
  }, 30_000)

  test('web output is byte-reproducible across repeated adapter instances', async () => {
    await checkBrandAssets(repositoryRoot, ['web'])
  })

  test('normalizes ICNS frame ordering without changing frame bytes', () => {
    const chunk = (type: string) => {
      const buffer = Buffer.alloc(9)
      buffer.write(type)
      buffer.writeUInt32BE(9, 4)
      buffer[8] = 42
      return buffer
    }
    const a = chunk('ic07'),
      b = chunk('ic08')
    const header = Buffer.alloc(8)
    header.write('icns')
    header.writeUInt32BE(26, 4)
    expect(canonicalIcns(Buffer.concat([header, b, a]))).toEqual(Buffer.concat([header, a, b]))
    expect(() => canonicalIcns(Buffer.from('icns'))).toThrow('header')
    const bad = Buffer.concat([header, a, b])
    bad.writeUInt32BE(0, 12)
    expect(() => canonicalIcns(bad)).toThrow('chunk length')
  })

  test('rejects ICO frames that point outside their container', () => {
    const bad = Buffer.from(file('favicon.ico'))
    bad.writeUInt32LE(bad.length, 18)
    expect(() => icoSizes(bad)).toThrow('bounds')
  })
})
