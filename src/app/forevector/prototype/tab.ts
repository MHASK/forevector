import { computed } from 'vue'

import { propertiesTab } from '@/app/ai/chat/panel'
import { editorMode } from '@/app/forevector/workspace'

/**
 * Forevector: whether the right panel shows the Prototype tab, while which the canvas draws the
 * prototype's connections and flow starts, as Figma's does.
 */
export const prototypeTabShown = computed(
  () => propertiesTab.value === 'prototype' && editorMode.value !== 'dev'
)

/** Shows the Prototype tab, or Design again when it shows, as Figma's Shift+E does. */
export function togglePrototypeTab(): void {
  propertiesTab.value = prototypeTabShown.value ? 'design' : 'prototype'
}
