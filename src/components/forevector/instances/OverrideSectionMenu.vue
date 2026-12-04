<script setup lang="ts">
/**
 * Right-clicking a section of the Design panel whose property the selected layer overrides in its
 * instance (Fill, Stroke, Effects, Appearance, Typography, Layout, Layout guide) offers that
 * property's reset, as Figma's "Reset fill". It sits inside the panel and listens on it; a
 * right-click anywhere else is left as it was.
 */
import { useEventListener } from '@vueuse/core'
import { ContextMenuContent, ContextMenuItem, ContextMenuPortal } from 'reka-ui'
import { shallowRef, useTemplateRef } from 'vue'

import type { OverrideProperty } from '@open-pencil/core'
import { useSelectionState } from '@open-pencil/vue/editor/selection-state'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { RESET_LABELS, sectionOverrideProperty } from '@/app/forevector/instances/reset'
import AppContextMenuRoot from '@/components/ui/menu/AppContextMenuRoot.vue'
import AppContextMenuTrigger from '@/components/ui/menu/AppContextMenuTrigger.vue'
import { useMenuUI } from '@/components/ui/menu/menu'

const store = useEditorStore()
const { selectedNode } = useSelectionState()
const panels = useMessages('panels')
const instances = useMessages('panels/instances')
const menuCls = useMenuUI()

const anchor = useTemplateRef<HTMLElement>('anchor')
const property = shallowRef<OverrideProperty | null>(null)

// The menu opens at the pointer, as a context menu does, from a right-click on the panel that
// names an overridden section; the trigger itself takes no room.
useEventListener(
  () => anchor.value?.parentElement,
  'contextmenu',
  (event: MouseEvent) => {
    const node = selectedNode.value
    if (!node || event.defaultPrevented || !(event.target instanceof Element)) return
    const label = event.target.closest('section[aria-label]')?.getAttribute('aria-label')
    const found = label ? sectionOverrideProperty(label, panels.value) : null
    if (!found || !store.getOverriddenProperties(node.id).includes(found)) return
    property.value = found
    event.preventDefault()
    anchor.value?.dispatchEvent(
      new MouseEvent('contextmenu', { clientX: event.clientX, clientY: event.clientY })
    )
  }
)

function reset() {
  const node = selectedNode.value
  if (node && property.value) store.resetInstanceOverrides([node.id], property.value)
}
</script>

<template>
  <AppContextMenuRoot>
    <AppContextMenuTrigger as-child>
      <span ref="anchor" class="hidden" />
    </AppContextMenuTrigger>
    <ContextMenuPortal>
      <ContextMenuContent :class="menuCls.content">
        <ContextMenuItem
          v-if="property"
          data-test-id="section-reset-override"
          :class="menuCls.item"
          @select="reset"
        >
          {{ instances[RESET_LABELS[property]] }}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenuPortal>
  </AppContextMenuRoot>
</template>
