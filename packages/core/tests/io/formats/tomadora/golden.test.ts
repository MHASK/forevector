import { describe, expect, test } from 'bun:test'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'

import { cardGraph, expectSameGraph, folderBytes } from '#core-tests/helpers/tomadora'

import { decodeTomadoraFolder, encodeTomadoraFolder } from '@open-pencil/core/io'

const GOLDEN = join(import.meta.dir, 'golden', 'card.tomadora')

/** Writes the golden folder again: `TOMADORA_GOLDEN=write bun test …/golden.test.ts`. */
const REWRITE = process.env.TOMADORA_GOLDEN === 'write'

async function goldenFiles(): Promise<Map<string, Uint8Array>> {
  const entries = await readdir(GOLDEN, { recursive: true, withFileTypes: true })
  const files = new Map<string, Uint8Array>()
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const path = join(entry.parentPath, entry.name)
    files.set(relative(GOLDEN, path).split(sep).join('/'), new Uint8Array(await readFile(path)))
  }
  return new Map([...files].toSorted(([a], [b]) => (a < b ? -1 : 1)))
}

describe('.tomadora golden folder', () => {
  test('the card document writes exactly the golden files', async () => {
    const written = folderBytes(encodeTomadoraFolder(cardGraph()))
    if (REWRITE) {
      for (const [path, bytes] of written) {
        await mkdir(dirname(join(GOLDEN, path)), { recursive: true })
        await writeFile(join(GOLDEN, path), bytes)
      }
    }
    expect(await goldenFiles()).toEqual(written)
  })

  test('the golden files read as the card document and write themselves again', async () => {
    const golden = await goldenFiles()
    const { graph } = await decodeTomadoraFolder(async (path) => golden.get(path) ?? null)
    expectSameGraph(graph, cardGraph())
    expect(folderBytes(encodeTomadoraFolder(graph))).toEqual(golden)
  })
})
