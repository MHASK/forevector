import { describe, expect, test } from 'bun:test'

import { CloudCanvasStore, type CloudCanvasSession } from '@/app/forevector/canvas/cloud'
import { canWrite, listJSON, readFile, removeFile, writeFile } from '@/app/forevector/canvas/files'
import { projectFromFiles, projectTexts } from '@/app/forevector/canvas/project'

const session = (permission: 'view' | 'edit'): CloudCanvasSession => ({
  ref: { serverId: 'server', workspaceId: 'workspace', documentId: 'document' },
  link: { server: 'http://localhost:8787', documentId: 'document' },
  name: 'Landing',
  permission,
  canManageSharing: permission === 'edit'
})

const texts = {
  'canvas.json': JSON.stringify({
    v: 3,
    title: 'Landing',
    boards: { 'hero.dc.html': { x: 0, y: 0, w: 1440, h: 900 } }
  }),
  'hero.dc.html': '<x-dc>hero</x-dc>',
  'brand.json': '{"name":"Acme"}',
  'tokens/core.json': '{}',
  'tokens/$themes.json': '[]'
}

describe('a canvas stored on a team server', () => {
  test('opens from its files and copies back out whole', async () => {
    const store = new CloudCanvasStore(session('edit'), { texts, assets: {} }, 'revision')
    store.saver = false
    const project = projectFromFiles(texts, { kind: 'store', store }, 'Landing')
    expect(project.manifest.title).toBe('Landing')
    expect([...project.files.keys()]).toEqual(['hero.dc.html'])
    expect(await listJSON(project.source, 'tokens/')).toEqual(['core.json'])
    const copied = await projectTexts(project)
    expect(copied).toMatchObject({
      'hero.dc.html': texts['hero.dc.html'],
      'brand.json': texts['brand.json'],
      'tokens/core.json': '{}',
      'tokens/$themes.json': '[]'
    })
    expect(JSON.parse(copied['canvas.json'] ?? '')).toMatchObject({ title: 'Landing' })
  })

  test('takes writes for editors, in the order they come', async () => {
    const store = new CloudCanvasStore(session('edit'), { texts: {}, assets: {} }, null)
    store.saver = false
    const source = { kind: 'store', store } as const
    expect(canWrite(source)).toBe(true)
    const first = await writeFile(source, 'a.dc.html', 'one')
    const second = await writeFile(source, 'assets/logo.png', new Blob([Uint8Array.from([1, 2])]))
    expect(second).toBeGreaterThan(first ?? 0)
    expect(await readFile(source, 'a.dc.html')).toBe('one')
    expect(store.folder().assets['assets/logo.png']).toEqual(Uint8Array.from([1, 2]))
    await removeFile(source, 'a.dc.html')
    expect(await readFile(source, 'a.dc.html')).toBeNull()
  })

  test('is read-only for viewers', async () => {
    const store = new CloudCanvasStore(session('view'), { texts, assets: {} }, 'revision')
    const source = { kind: 'store', store } as const
    expect(canWrite(source)).toBe(false)
    expect(writeFile(source, 'hero.dc.html', 'vandal')).rejects.toThrow()
    await removeFile(source, 'hero.dc.html')
    expect(await readFile(source, 'hero.dc.html')).toBe(texts['hero.dc.html'])
  })
})
