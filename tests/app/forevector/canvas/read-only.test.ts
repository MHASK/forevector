import { afterEach, describe, expect, test } from 'bun:test'

import { projectFromFiles } from '@/app/forevector/canvas/project'
import {
  editManifest,
  openProject,
  project,
  readOnly,
  redo,
  undo
} from '@/app/forevector/canvas/state'

const texts = {
  'canvas.json': JSON.stringify({
    v: 3,
    title: 'Landing',
    boards: { 'hero.dc.html': { x: 0, y: 0, w: 1440, h: 900 } }
  }),
  'hero.dc.html': '<x-dc>hero</x-dc>'
}

afterEach(() => {
  readOnly.value = false
})

describe('a canvas open to view only', () => {
  test('keeps its manifest whatever asks to change it', () => {
    openProject(projectFromFiles(texts, { kind: 'memory' }, 'Landing'))
    editManifest((current) => (current.manifest.title = 'Edited'))
    expect(project.value?.manifest.title).toBe('Edited')
    undo()
    expect(project.value?.manifest.title).toBe('Landing')

    readOnly.value = true
    editManifest((current) => (current.manifest.title = 'Viewer'))
    expect(project.value?.manifest.title).toBe('Landing')
    redo()
    expect(project.value?.manifest.title).toBe('Landing')
  })
})
