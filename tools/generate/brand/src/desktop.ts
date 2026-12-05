import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { appArtwork, loadArtwork } from './artwork.ts'
import { desktopFiles } from './config.ts'
import { canonicalIcns, icoSizes, icnsChunks, icoFrames } from './validate.ts'
import type { BrandFiles } from './web.ts'

/**
 * Files and frames of 32px and under come from the hinted 16px master, whose shapes
 * keep their gaps there; larger ones from the main mark. ICNS `is32`/`s8mk` and `il32`/`l8mk` are
 * the 16 and 32px bitmaps and `ic11` is 16pt at 2x.
 */
const SMALL_FILES = new Set(['32x32.png', 'Square30x30Logo.png'])
const SMALL_ICNS = new Set(['is32', 's8mk', 'il32', 'l8mk', 'ic11'])
const SMALL_ICO = 32

async function tauriIcons(directory: string, name: string, svg: string): Promise<BrandFiles> {
  const source = join(directory, `${name}.svg`)
  await writeFile(source, svg)
  // Direct native CLI API: no shell, package download, recursive npm script, or Rust build.
  const { run } = await import('@tauri-apps/cli')
  await run(['icon', source, '--output', join(directory, name)], 'tauri')
  const files: BrandFiles = new Map()
  for (const file of desktopFiles) files.set(file, await readFile(join(directory, name, file)))
  return files
}

/** One ICNS from two: the small chunks from `small`, the rest from `large`. */
function mergeIcns(large: Buffer, small: Buffer): Buffer {
  const chunks = [
    ...icnsChunks(large).filter((chunk) => !SMALL_ICNS.has(chunk.toString('ascii', 0, 4))),
    ...icnsChunks(small).filter((chunk) => SMALL_ICNS.has(chunk.toString('ascii', 0, 4)))
  ]
  const header = Buffer.alloc(8)
  header.write('icns', 'ascii')
  header.writeUInt32BE(8 + chunks.reduce((sum, chunk) => sum + chunk.length, 0), 4)
  return canonicalIcns(Buffer.concat([header, ...chunks]))
}

/** One ICO from two: frames up to {@link SMALL_ICO} from `small`, larger ones from `large`. */
function mergeIco(large: Buffer, small: Buffer): Buffer {
  const frames = [
    ...icoFrames(small).filter((frame) => frame.size <= SMALL_ICO),
    ...icoFrames(large).filter((frame) => frame.size > SMALL_ICO)
  ].sort((a, b) => a.size - b.size)
  const header = Buffer.alloc(6 + frames.length * 16)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(frames.length, 4)
  let offset = header.length
  frames.forEach((frame, index) => {
    frame.entry.copy(header, 6 + index * 16, 0, 8)
    header.writeUInt32LE(frame.data.length, 6 + index * 16 + 8)
    header.writeUInt32LE(offset, 6 + index * 16 + 12)
    offset += frame.data.length
  })
  const ico = Buffer.concat([header, ...frames.map((frame) => frame.data)])
  icoSizes(ico)
  return ico
}

export async function generateDesktop(root: string): Promise<BrandFiles> {
  const directory = await mkdtemp(join(tmpdir(), 'onnich-icons-'))
  try {
    const { adapter, main, micro } = await loadArtwork(root)
    const large = await tauriIcons(directory, 'main', appArtwork(main, adapter, 'desktop'))
    const small = await tauriIcons(
      directory,
      'micro',
      appArtwork(micro, adapter, 'desktop', { micro: true })
    )
    const files: BrandFiles = new Map()
    for (const name of desktopFiles) {
      const bytes = (SMALL_FILES.has(name) ? small : large).get(name)
      if (!bytes) throw new Error(`Tauri did not produce ${name}`)
      files.set(name, bytes)
    }
    files.set(
      'icon.icns',
      mergeIcns(
        large.get('icon.icns') ?? Buffer.alloc(0),
        small.get('icon.icns') ?? Buffer.alloc(0)
      )
    )
    files.set(
      'icon.ico',
      mergeIco(large.get('icon.ico') ?? Buffer.alloc(0), small.get('icon.ico') ?? Buffer.alloc(0))
    )
    return files
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}
