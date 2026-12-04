import { describe, expect, test } from 'bun:test'

import { expectSameGraph, folderBytes, memoryReader, richGraph } from '#core-tests/helpers/tomadora'

import {
  decodeTomadoraFolder,
  encodeTomadoraFolder,
  TomadoraFormatError,
  type TomadoraFormatErrorCode
} from '@open-pencil/core/io'

import { migrateFolder, type FolderMigration } from '#core/io/formats/tomadora/migrations'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const HERO = 'pages/page-1_1-2/hero-dark-v2_1-3.json'

/** The rich document's folder with `edit` applied to its files. */
function editedFolder(edit: (files: Map<string, Uint8Array>) => void): Map<string, Uint8Array> {
  const files = folderBytes(encodeTomadoraFolder(richGraph()))
  edit(files)
  return files
}

function editText(files: Map<string, Uint8Array>, path: string, edit: (text: string) => string) {
  const bytes = files.get(path)
  if (!bytes) throw new Error(`no ${path}`)
  files.set(path, encoder.encode(edit(decoder.decode(bytes))))
}

async function failure(files: Map<string, Uint8Array>): Promise<TomadoraFormatError> {
  try {
    await decodeTomadoraFolder(memoryReader(files))
  } catch (error) {
    if (error instanceof TomadoraFormatError) return error
    throw error
  }
  throw new Error('expected the read to fail')
}

async function expectFailure(
  files: Map<string, Uint8Array>,
  code: TomadoraFormatErrorCode,
  path: string | null
) {
  const error = await failure(files)
  expect({ code: error.code, path: error.path }).toEqual({ code, path })
}

describe('.tomadora read safety', () => {
  test('refuses a file git left a merge conflict in, naming it', async () => {
    const files = editedFolder((folder) =>
      editText(folder, HERO, (text) =>
        text.replace(
          '"width": 1440,',
          '<<<<<<< HEAD\n  "width": 1440,\n=======\n  "width": 1280,\n>>>>>>> theirs'
        )
      )
    )
    await expectFailure(files, 'conflict-markers', HERO)
  })

  test('refuses references that leave the folder', async () => {
    for (const ref of [
      '../../../outside.json',
      '/etc/passwd',
      'C:/Windows/win.ini',
      '..\\\\outside.json',
      '.git/config'
    ]) {
      const files = editedFolder((folder) =>
        editText(folder, 'pages/page-1_1-2/page.json', (text) =>
          text.replace('"hero-dark-v2_1-3.json"', JSON.stringify(ref))
        )
      )
      expect((await failure(files)).code).toBe('unsafe-path')
    }
    const variables = editedFolder((folder) =>
      editText(folder, 'document.json', (text) =>
        text.replace('"variables/colors_1-25.json"', '"../colors.json"')
      )
    )
    await expectFailure(variables, 'unsafe-path', '../colors.json')
    const asset = editedFolder((folder) =>
      editText(folder, 'document.json', (text) =>
        text.replace(/"[0-9a-f]{40}\.png"/, '"../../secret.png"')
      )
    )
    await expectFailure(asset, 'unsafe-path', 'assets/../../secret.png')
  })

  test('names a file the folder lacks', async () => {
    await expectFailure(
      editedFolder((folder) => folder.delete(HERO)),
      'missing-file',
      HERO
    )
    const blob = [...folderBytes(encodeTomadoraFolder(richGraph())).keys()].find((path) =>
      path.startsWith('blobs/')
    )
    await expectFailure(
      editedFolder((folder) => folder.delete(blob ?? '')),
      'missing-file',
      blob ?? null
    )
  })

  test('refuses bytes that do not match their name', async () => {
    const files = editedFolder((folder) => {
      for (const path of folder.keys()) {
        if (path.startsWith('blobs/')) folder.set(path, new Uint8Array([1, 2, 3]))
      }
    })
    expect((await failure(files)).code).toBe('invalid')
  })

  test('refuses files that break their shape', async () => {
    const cases: Array<[string, (text: string) => string]> = [
      ['document.json', (text) => text.replace('"format": "tomadora"', '"format": "other"')],
      ['document.json', (text) => text.replace('"formatVersion": 1', '"formatVersion": 0')],
      ['document.json', (text) => text.replace('"kind": "board"', '"kind": "poster"')],
      ['document.json', (text) => text.slice(0, 40)],
      [HERO, (text) => text.replace('"id": "1:3",', '')],
      [HERO, (text) => text.replace('"id": "1:4"', '"id": "1:3"')],
      [HERO, (text) => text.replace('{ "$bytes": "AQAAwH8AAAAA" }', '{ "$bytes": "!!" }')],
      [HERO, (text) => text.replace('{ "$num": "Infinity" }', '{ "$num": "lots" }')],
      [HERO, (text) => text.replace('{ "$id": "gone:1" }', '{ "$id": "gone:1", "x": 1 }')]
    ]
    for (const [path, edit] of cases) {
      const error = await failure(editedFolder((folder) => editText(folder, path, edit)))
      expect({ code: error.code, path: error.path }).toEqual({ code: 'invalid', path })
    }
    const notText = editedFolder((folder) => folder.set(HERO, new Uint8Array([0xff, 0xfe, 0])))
    await expectFailure(notText, 'invalid', HERO)
  })

  test('refuses a file too large to be a document file', async () => {
    const files = editedFolder((folder) => folder.set(HERO, new Uint8Array(64 * 1024 * 1024 + 1)))
    await expectFailure(files, 'too-large', HERO)
  })

  test('opens a newer version read-only, reading what it knows', async () => {
    const graph = richGraph()
    const files = folderBytes(encodeTomadoraFolder(graph))
    editText(files, 'document.json', (text) =>
      text.replace('"formatVersion": 1', '"formatVersion": 7,\n  "futureField": { "x": 1 }')
    )
    const result = await decodeTomadoraFolder(memoryReader(files))
    expect(result).toMatchObject({ formatVersion: 7, readOnly: true, migratedFrom: null })
    expectSameGraph(result.graph, graph)
  })
})

describe('.tomadora migrations', () => {
  const folder = () => {
    const manifest: Record<string, unknown> = { format: 'tomadora', formatVersion: 1, names: ['a'] }
    return { manifest, files: new Map<string, unknown>() }
  }
  const renamed: FolderMigration = (current) => ({
    ...current,
    manifest: { ...current.manifest, labels: current.manifest.names, names: undefined }
  })
  const counted: FolderMigration = (current) => {
    current.files.set('count.json', { migrated: true })
    return current
  }

  test('chain each step up to the current version', () => {
    const migrations = new Map([
      [1, renamed],
      [2, counted]
    ])
    const result = migrateFolder(folder(), 1, 3, migrations)
    expect(result.manifest).toMatchObject({ formatVersion: 3, labels: ['a'] })
    expect(result.files.get('count.json')).toEqual({ migrated: true })
    expect(migrateFolder(folder(), 2, 3, migrations).manifest.labels).toBeUndefined()
  })

  test('stop where a step is missing', () => {
    expect(() => migrateFolder(folder(), 1, 3, new Map([[2, counted]]))).toThrow(
      'No migration from format version 1'
    )
  })

  test('leave the current version as it is', () => {
    const current = folder()
    expect(migrateFolder(current, 1, 1, new Map())).toBe(current)
  })
})
