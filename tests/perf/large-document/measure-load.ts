/**
 * Times the parts of opening a `.fig` that need no canvas, under Bun: reading the archive with
 * every page left to load, loading the first page, and laying it out. Fonts and drawing are
 * measured in the app.
 *
 *   bun tests/perf/large-document/measure-load.ts large-document.fig [--runs 5]
 *   bun --cpu-prof tests/perf/large-document/measure-load.ts large-document.fig --runs 1
 */

import { createEditor } from '@open-pencil/core'
import { parseFigFile } from '@open-pencil/core/io/formats/fig'
import { computeAllLayouts } from '@open-pencil/core/layout'

import { printJSON, readArgs, readBytes } from './args'

const { options: values, positionals } = readArgs({ runs: '5' })

const path = positionals[0]
if (!path) throw new Error('Name the .fig to open')
const bytes = await readBytes(path)
const runs = Number(values.runs)

type Phase = 'parse' | 'populate' | 'layout' | 'all pages'
const samples: Record<Phase, number[]> = { parse: [], populate: [], layout: [], 'all pages': [] }

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

for (let run = 0; run < runs; run++) {
  const buffer = bytes.slice(0)
  let started = performance.now()
  const graph = await parseFigFile(buffer, { populate: 'none' })
  samples.parse.push(performance.now() - started)

  const pages = graph.getPages()
  const first = pages.at(0)
  if (!first) throw new Error('The document has no pages')
  const rest = pages.slice(1)
  const editor = createEditor({ graph, skipInitialGraphSetup: true })
  started = performance.now()
  await editor.loadPageNodes(first.id)
  samples.populate.push(performance.now() - started)

  started = performance.now()
  graph.applyDerivedLayoutDuring(() => computeAllLayouts(graph, first.id))
  samples.layout.push(performance.now() - started)

  started = performance.now()
  for (const page of rest) await editor.loadPageNodes(page.id)
  samples['all pages'].push(performance.now() - started)
  editor.dispose()
}

await printJSON({
  file: path,
  runs,
  medianMs: Object.fromEntries(
    Object.entries(samples).map(([phase, values]) => [phase, Math.round(median(values))])
  ),
  samplesMs: Object.fromEntries(
    Object.entries(samples).map(([phase, values]) => [phase, values.map(Math.round)])
  )
})
