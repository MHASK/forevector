import { describe, expect, test } from 'bun:test'

import { ALL_TOOLS, getTool, setupToolTest } from '#core-tests/helpers/tools'

import { toolChangesDocument } from '@onnich/core/tools'
import { expectDefined } from '@onnich/test-support/assert'

function targetsOf(name: string, args: Record<string, unknown>): readonly string[] {
  const { figma } = setupToolTest()
  const targets = expectDefined(getTool(name).targets, `${name} targets`)
  return targets(figma, args)
}

describe('the layers a tool call changes', () => {
  test('every tool that changes the document says which layers a call changes', () => {
    const missing = ALL_TOOLS.filter((tool) => toolChangesDocument(tool) && !tool.targets)
    expect(missing.map((tool) => tool.name)).toEqual([])
    // Reading and moving the view change no layer.
    for (const tool of ALL_TOOLS.filter((candidate) => !toolChangesDocument(candidate))) {
      expect(tool.targets).toBeUndefined()
    }
  })

  test('layer arguments name targets, at the top and in a batch’s entries', () => {
    expect(targetsOf('update_node', { id: '1:2', x: 4 })).toEqual(['1:2'])
    expect(targetsOf('render', { parent_id: '1:3', replace_id: '1:4', jsx: '<Frame />' })).toEqual([
      '1:3',
      '1:4'
    ])
    expect(
      targetsOf('batch_update', { operations: [{ id: '1:5', name: 'A' }, { id: '1:6' }] })
    ).toEqual(['1:5', '1:6'])
  })

  test('tools that name their layers otherwise declare them', () => {
    expect(targetsOf('set_status', { node: '1:2', status: null })).toEqual(['1:2'])
    expect(targetsOf('create_spec', { markdown: '# Spec', parent: '1:3' })).toEqual(['1:3'])
    expect(targetsOf('create_spec', { markdown: '# Spec' })).toEqual([])
    expect(targetsOf('set_animations', { layers: ['1:4', '1:5'], animation: null })).toEqual([
      '1:4',
      '1:5'
    ])
    expect(
      targetsOf('search_stock_photos', {
        requests: JSON.stringify([{ id: '1:6', query: 'mountain' }, { query: 'no id' }])
      })
    ).toEqual(['1:6'])
    expect(targetsOf('create_page', { name: 'Two' })).toEqual([])
    // Wrong arguments name nothing; the call itself reports them.
    expect(targetsOf('set_status', { node: 7 })).toEqual([])
  })

  test('a patch targets the layers its hunks change, and a lint fix the layers it fixes', () => {
    const { figma } = setupToolTest()
    const frame = figma.createFrame()
    frame.name = 'Hero'
    const image = figma.createRectangle()
    image.name = 'Hero image'
    frame.appendChild(image)
    image.x = 40.5

    const patch = expectDefined(getTool('apply_patch').targets, 'apply_patch targets')
    expect(patch(figma, { patch: `@@ /Hero/Hero image #${image.id}\n+opacity={0.3}` })).toEqual([
      image.id
    ])
    expect(patch(figma, { patch: 'not a patch' })).toEqual([])

    const lintFix = expectDefined(getTool('lint_fix').targets, 'lint_fix targets')
    expect(lintFix(figma, { suggestions: false })).toContain(image.id)
    expect(lintFix(figma, { ids: [frame.id], rules: ['no-such-rule'] })).toEqual([])
  })
})
