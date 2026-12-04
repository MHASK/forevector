import { mkdir, readdir, readFile, rmdir, unlink, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'

import { defineCommand } from 'citty'

import { encodeTomadoraFolder, isTomadoraFolderName } from '@open-pencil/core/io'
import { layoutAuthoredNodes } from '@open-pencil/core/layout'
import { writeFileAtomic } from '@open-pencil/core/node/fs'
import type { SceneGraph } from '@open-pencil/scene-graph'

import { requireFile } from '#cli/app/client'
import { FONT_POLICIES, reportFontStatus } from '#cli/commands/export/font-policy'
import { ok, printError } from '#cli/format'
import {
  cliIO as io,
  loadDocument,
  measureDocumentText,
  populateWholeDocument,
  writeFigDocument
} from '#cli/headless'

function writableFormatIds(): string[] {
  return io.listWritableFormats().map((format) => format.id)
}

function defaultOutput(file: string, format: string): string {
  const base = basename(file, extname(file))
  return resolve(`${base}.${format.toLowerCase()}`)
}

/** Every file under `folder` by its path inside it, `/`-separated, hidden files and folders left out. */
async function listFolder(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => [])
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .filter((path) => !path.split('/').some((segment) => segment.startsWith('.')))
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, index) => byte === b[index])
}

/**
 * Forevector: why `output` cannot take a `.tomadora` folder, or null when it can: its name must
 * end in `.tomadora`, and a folder that holds files but no `document.json` is not one, so it is
 * left as it is.
 */
async function tomadoraOutputProblem(output: string): Promise<string | null> {
  if (!isTomadoraFolderName(output)) return `A Tomadora folder's name ends in .tomadora: ${output}`
  const existing = await listFolder(output)
  if (existing.length > 0 && !existing.includes('document.json')) {
    return `${output} holds files but is not a Tomadora folder. Nothing was written.`
  }
  return null
}

/**
 * Forevector: writes `graph` as the `.tomadora` folder `output`: each file at its path (one that
 * holds the same bytes already is left alone), then removes the files and folders a previous
 * version wrote that this one does not. Hidden files, such as `.git` or `.DS_Store`, are kept.
 */
async function writeTomadoraFolder(graph: SceneGraph, output: string): Promise<void> {
  const existing = await listFolder(output)
  const files = encodeTomadoraFolder(graph)
  const encoder = new TextEncoder()
  for (const file of files) {
    const path = join(output, ...file.path.split('/'))
    const bytes = typeof file.data === 'string' ? encoder.encode(file.data) : file.data
    const current = await readFile(path).catch(() => null)
    if (current && sameBytes(new Uint8Array(current), bytes)) continue
    await mkdir(dirname(path), { recursive: true })
    await writeFileAtomic(path, bytes)
  }
  const written = new Set(files.map((file) => file.path))
  const stale = existing.filter((path) => !written.has(path))
  for (const path of stale) await unlink(join(output, ...path.split('/')))
  // Folders the stale files leave empty, deepest first.
  const folders = new Set<string>()
  for (const path of stale) {
    const parts = path.split('/')
    for (let i = 1; i < parts.length; i++) folders.add(parts.slice(0, i).join('/'))
  }
  for (const folder of [...folders].sort((a, b) => b.length - a.length)) {
    await rmdir(join(output, ...folder.split('/'))).catch(() => undefined)
  }
}

export default defineCommand({
  meta: { description: 'Convert a document to another writable format' },
  args: {
    file: {
      type: 'positional',
      description: 'Input document file path',
      required: true
    },
    output: {
      type: 'string',
      alias: 'o',
      description: 'Output file path, or folder for tomadora (default: <name>.<format>)',
      required: false
    },
    format: {
      type: 'string',
      alias: 'f',
      description: 'Output format: fig or tomadora, a folder for git (default: fig)',
      default: 'fig'
    },
    'font-policy': {
      type: 'string',
      description:
        'When a font of the document is missing: warn, strict (fail without writing), or allow (default: warn)',
      default: 'warn'
    }
  },
  async run({ args }) {
    const format = args.format.toLowerCase()
    const writableFormats = writableFormatIds()
    if (!writableFormats.includes(format)) {
      printError(`Invalid format "${args.format}". Use ${writableFormats.join(', ')}.`)
      process.exit(1)
    }

    if (!FONT_POLICIES.has(args['font-policy'])) {
      printError(`Invalid font policy "${args['font-policy']}". Use warn, strict, or allow.`)
      process.exit(1)
    }

    const file = requireFile(args.file)
    const output = args.output ? resolve(args.output) : defaultOutput(file, format)
    const problem = format === 'tomadora' ? await tomadoraOutputProblem(output) : null
    if (problem) {
      printError(problem)
      process.exit(1)
    }
    const graph = await loadDocument(file)
    populateWholeDocument(graph)
    // A format that stores layout intent, such as .pen, was laid out as it was read, with its
    // text estimated. The output keeps those sizes, so lay it out again with its text measured
    // in its own fonts, as the app and raster export draw it.
    if (io.findReader(file)?.laysOutOnRead) {
      reportFontStatus(await measureDocumentText(graph), args['font-policy'])
      layoutAuthoredNodes(
        graph,
        graph.getPages(true).map((page) => page.id)
      )
    }
    if (format === 'fig') await writeFigDocument(graph, output)
    // Forevector: a `.tomadora` folder is many files, which `writeDocument`'s one file is not.
    else if (format === 'tomadora') await writeTomadoraFolder(graph, output)
    else await writeFile(output, (await io.writeDocument(format, graph)).data as Uint8Array)
    console.log(ok(`Converted ${file} → ${output}`))
  }
})
