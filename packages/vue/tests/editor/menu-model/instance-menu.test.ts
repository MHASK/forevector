import { describe, expect, test } from 'bun:test'

import { ref } from 'vue'

import type { EditorCommandId } from '@open-pencil/vue/editor/commands'

import { buildCanvasContextMenu, type CanvasMenuOptions } from '#vue/editor/menu-model/canvas'

/** The canvas menu's command ids, with the given commands enabled and the rest disabled. */
function menuIds(isInstance: boolean, enabled: readonly EditorCommandId[]) {
  const menu = buildCanvasContextMenu({
    commandMenuItem: (id: EditorCommandId) => ({ id, label: id, disabled: !enabled.includes(id) }),
    otherPages: [],
    moveSelectionToPage: (pageId: string) => pageId,
    selection: {
      hasSelection: ref(true),
      isGroup: ref(false),
      isComponent: ref(false),
      isInstance: ref(isInstance),
      isIcon: ref(false),
      canCreateComponentSet: ref(false),
      canCreateSlot: ref(false),
      canUngroup: ref(false),
      canAutoArrange: ref(false),
      thumbnailAction: ref<'set' | 'restore' | null>(null)
    } as CanvasMenuOptions['selection'],
    t: { moveToPage: 'Move to page', autoArrange: 'Auto arrange' }
  })
  return menu.flatMap((item) => (item.separator ? [] : [item.id]))
}

describe('canvas menu for instances', () => {
  test('offers Push changes and Reset all changes only while they can run', () => {
    const all: EditorCommandId[] = ['selection.pushOverridesToMain', 'selection.resetAllOverrides']
    expect(menuIds(true, all)).toEqual(expect.arrayContaining(all))
    expect(menuIds(true, [])).not.toContain('selection.resetAllOverrides')
    expect(menuIds(true, [])).not.toContain('selection.pushOverridesToMain')
    expect(menuIds(false, all)).not.toContain('selection.resetAllOverrides')
  })

  test('offers Create multiple components for several layers', () => {
    expect(menuIds(false, ['selection.createMultipleComponents'])).toContain(
      'selection.createMultipleComponents'
    )
    expect(menuIds(false, [])).not.toContain('selection.createMultipleComponents')
  })
})
