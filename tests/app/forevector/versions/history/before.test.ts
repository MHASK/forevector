import { describe, expect, test } from 'bun:test'

import { createEditor } from '@open-pencil/core'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createEditorStore } from '@/app/editor/session'
import { restoreDocument } from '@/app/forevector/versions/history/restore'
import { versionsEngine } from '@/app/forevector/versions/ports'
import { mergeBeforeSnapshotKey } from '@/app/forevector/versions/snapshots'

import { approved, layer, rename, setup } from '../branches/harness'

describe('main before a merge', () => {
  test('is kept on the merging device, and restoring it undoes the merge', async () => {
    const s = setup(versionsEngine)
    const branch = await approved(s, [rename('Button', 'Get started')])
    const outcome = await s.lifecycle.mergeBranch(branch.id)
    expect(outcome.merged).toBe(true)
    const merged = s.docs.merged()
    expect(layer(merged, 'Get started')).toBeDefined()

    const bytes = expectDefined(await s.snapshots.get(mergeBeforeSnapshotKey(branch.id)))
    const before = await s.docs.host.readGraph({ bytes, name: 'Onboarding', kind: 'design' })
    expect(layer(before, 'Button')).toBeDefined()

    const document = createEditorStore(merged)
    const restored = restoreDocument(document, versionsEngine.snapshot(before), 'Restored')
    expect(restored).toEqual({ restored: true })
    expect(layer(document.graph, 'Button')).toBeDefined()
    expect([...document.graph.nodes.values()].some((node) => node.name === 'Get started')).toBe(
      false
    )
  })
})

describe('a version shown read-only', () => {
  test('answers the reads its canvas and menus make as they draw', () => {
    const editor = createEditor()
    editor.setReadOnly(true)
    expect(editor.specInsertQuery()).toBeNull()
    expect(editor.canArrangeNodes([])).toBe(false)
    expect(editor.canAutoArrangeNodes([])).toBe(false)
    expect(editor.canUngroup([])).toBe(false)
    expect(editor.canWrapInSection([])).toBe(false)
  })
})
