import { describe, expect, setDefaultTimeout, test } from 'bun:test'
import { mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { runCommand } from 'citty'

import { FIXTURES } from '@open-pencil/test-support/paths'

import convertCommand from '#cli/commands/convert'
import { loadDocument } from '#cli/headless'

setDefaultTimeout(60_000)

const SOURCE = join(FIXTURES, 'pencil_button.pen')

function layerNames(graph: Awaited<ReturnType<typeof loadDocument>>): string[] {
  return [...graph.getAllNodes()].map((node) => `${node.type} ${node.name}`).toSorted()
}

async function filesIn(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
    .toSorted()
}

describe('.tomadora folders in the CLI', () => {
  test('convert writes a folder that every command reads like the document', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'tomadora-convert-'))
    const folder = join(dir, 'Button.tomadora')
    await runCommand(convertCommand, { rawArgs: [SOURCE, '-f', 'tomadora', '-o', folder] })

    const files = await filesIn(folder)
    expect(files).toContain('document.json')
    expect(files.some((path) => path.startsWith('pages'))).toBe(true)
    expect(layerNames(await loadDocument(folder))).toEqual(layerNames(await loadDocument(SOURCE)))
    expect(layerNames(await loadDocument(join(folder, 'document.json')))).toEqual(
      layerNames(await loadDocument(SOURCE))
    )
  })

  test('writing again removes what the document no longer has, and keeps hidden files', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'tomadora-rewrite-'))
    const folder = join(dir, 'Button.tomadora')
    await runCommand(convertCommand, { rawArgs: [SOURCE, '-f', 'tomadora', '-o', folder] })
    const written = await filesIn(folder)
    await mkdir(join(folder, 'pages', 'old_1-1'), { recursive: true })
    await writeFile(join(folder, 'pages', 'old_1-1', 'page.json'), '{}\n')
    await writeFile(join(folder, '.gitattributes'), '* text eol=lf\n')

    // Written from itself, so its layers keep their ids: a `.pen` page gets a new one each read.
    await runCommand(convertCommand, { rawArgs: [folder, '-f', 'tomadora', '-o', folder] })
    expect(await filesIn(folder)).toEqual([...written, '.gitattributes'].toSorted())
  })
})
