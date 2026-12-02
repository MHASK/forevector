import { describe, expect, test } from 'bun:test'

import { runImport, UnreadableImportError, type ImportSource } from '@/app/forevector/import-run'

/** Records each step an import takes, with documents named after their files. */
function recorder(
  options: { unreadable?: string[]; failsToOpen?: string[]; failsToUpload?: string[] } = {}
) {
  const steps: string[] = []
  const failures: { name: string; error: unknown }[] = []
  return {
    steps,
    failures,
    run: (sources: ImportSource[], uploads: boolean) =>
      runImport<string>(sources, uploads, {
        readable: (name) => !options.unreadable?.includes(name),
        async open(source, keepSource) {
          if (options.failsToOpen?.includes(source.name)) throw new Error('cannot read')
          steps.push(`open ${source.name}${keepSource ? ' bound' : ''}`)
          return source.name
        },
        async upload(document) {
          if (options.failsToUpload?.includes(document)) throw new Error('upload failed')
          steps.push(`upload ${document}`)
        },
        async remember(_source, document) {
          steps.push(`remember ${document}`)
        },
        async close(document) {
          steps.push(`close ${document}`)
        },
        focus(document) {
          steps.push(`focus ${document}`)
        },
        progress(done, total) {
          steps.push(`progress ${done}/${total}`)
        },
        failed(name, error) {
          failures.push({ name, error })
        }
      })
  }
}

const picked = (name: string): ImportSource => ({
  name,
  file: new File([], name),
  handle: {} as FileSystemFileHandle
})

describe('Home import', () => {
  test('uploads every file to the place Home shows and keeps the first open', async () => {
    const run = recorder()
    const first = await run.run([picked('a.fig'), picked('b.sketch')], true)
    expect(first).toBe('a.fig')
    expect(run.steps).toEqual([
      'progress 0/2',
      'open a.fig',
      'upload a.fig',
      'progress 1/2',
      'open b.sketch',
      'upload b.sketch',
      'close b.sketch',
      'progress 2/2',
      'focus a.fig'
    ])
  })

  test('keeps local files where they are, listed in Recents', async () => {
    const run = recorder()
    await run.run([picked('a.fig'), picked('b.sketch')], false)
    expect(run.steps).toContain('open a.fig bound')
    expect(run.steps).toContain('remember b.sketch')
    expect(run.steps).toContain('close b.sketch')
    expect(run.steps).not.toContain('upload a.fig')
  })

  test('leaves a dropped file with no handle or path open, as nothing else finds it', async () => {
    const run = recorder()
    await run.run([picked('a.fig'), { name: 'b.fig', file: new File([], 'b.fig') }], false)
    expect(run.steps).not.toContain('close b.fig')
  })

  test('names each file it cannot import and goes on with the rest', async () => {
    const run = recorder({ unreadable: ['notes.txt'], failsToOpen: ['broken.fig'] })
    const first = await run.run(
      [picked('notes.txt'), picked('broken.fig'), picked('good.sketch')],
      true
    )
    expect(first).toBe('good.sketch')
    expect(run.failures.map((failure) => failure.name)).toEqual(['notes.txt', 'broken.fig'])
    expect(run.failures[0].error).toBeInstanceOf(UnreadableImportError)
    expect(run.steps.at(-1)).toBe('focus good.sketch')
  })

  test('keeps a file open when its upload fails, so nothing read is lost', async () => {
    const run = recorder({ failsToUpload: ['b.fig'] })
    await run.run([picked('a.fig'), picked('b.fig')], true)
    expect(run.failures.map((failure) => failure.name)).toEqual(['b.fig'])
    expect(run.steps).not.toContain('close b.fig')
  })
})
