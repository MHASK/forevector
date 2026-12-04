import { expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'

import { getInternalLibraryPage } from '#core/library/materialize'

test('library definitions go on one hidden page, also found under the name older files gave it', () => {
  const graph = new SceneGraph()
  const page = getInternalLibraryPage(graph)
  expect(page).toMatchObject({
    name: 'Tomadora library definitions',
    internalOnly: true,
    visible: false,
    locked: true
  })
  expect(getInternalLibraryPage(graph).id).toBe(page.id)

  const saved = new SceneGraph()
  const legacy = saved.addPage('OpenPencil library definitions')
  saved.updateNode(legacy.id, { internalOnly: true, visible: false, locked: true })
  const pages = saved.getPages(true).length
  expect(getInternalLibraryPage(saved).id).toBe(legacy.id)
  expect(saved.getPages(true)).toHaveLength(pages)
})
