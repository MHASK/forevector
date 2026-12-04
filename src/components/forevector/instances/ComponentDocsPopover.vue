<script setup lang="ts">
/**
 * A main component's (or component set's) description and documentation link, edited from the
 * component header as Figma's component configuration does. Each field commits as it loses
 * focus, one undo step each; the description shows in Assets and on every instance.
 */
import { PopoverClose, PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'
import { ref, watch } from 'vue'

import { getNodeEditCapability } from '@open-pencil/core'
import type { SceneNode } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'
import { useRetainedPopup } from '@open-pencil/vue/lifecycle/retention'

import { useEditorStore } from '@/app/editor/active-store'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import { useInlineSide } from '@/components/ui/direction/inline-side'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppTextarea from '@/components/ui/input/AppTextarea.vue'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import PanelFieldGroup from '@/components/ui/panel/PanelFieldGroup.vue'

const { node } = defineProps<{ node: SceneNode }>()

const store = useEditorStore()
const startSide = useInlineSide('start')
const panels = useMessages('panels')
const instances = useMessages('panels/instances')
const common = useMessages('common')
const { open, portalActive } = useRetainedPopup()
const styles = usePopoverUI({
  content: 'w-64 max-w-[calc(100vw-1rem)]',
  header: 'flex items-center gap-1.5 border-b border-border px-3 py-2',
  body: 'flex flex-col gap-3 p-3'
})

const description = ref(node.symbolDescription)
const link = ref(node.symbolLinks[0]?.uri ?? '')
// Opening shows the component's values now, edited elsewhere or undone since; closing keeps
// what a field still being typed in holds.
watch(open, (isOpen) => {
  if (!isOpen) {
    commitDescription()
    commitLink()
    return
  }
  description.value = node.symbolDescription
  link.value = node.symbolLinks[0]?.uri ?? ''
})

function commitDescription() {
  const next = description.value.trim()
  description.value = next
  store.setComponentDescription(node.id, next)
}

function commitLink() {
  const next = link.value.trim()
  link.value = next
  store.setComponentDocumentationLink(node.id, next)
}
</script>

<template>
  <AppPopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <IconButton
        :label="instances.editComponentDocs"
        :disabled="!getNodeEditCapability(store.graph, node.id).editable"
        data-test-id="component-docs"
      >
        <icon-lucide-book-open class="size-3.5" />
      </IconButton>
    </PopoverTrigger>
    <PopoverPortal v-if="portalActive">
      <PopoverContent
        :side="startSide"
        align="start"
        :side-offset="8"
        :aria-label="instances.editComponentDocs"
        :class="styles.content"
        @focus-outside.prevent
      >
        <div :class="styles.header">
          <icon-lucide-component class="size-3.5 text-component" />
          <h3 class="truncate text-xs font-semibold text-surface">{{ node.name }}</h3>
          <PopoverClose as-child>
            <AppButton :aria-label="common.close" class="ms-auto">
              <icon-lucide-x class="size-3.5" />
            </AppButton>
          </PopoverClose>
        </div>
        <div :class="styles.body">
          <PanelFieldGroup :label="panels.description">
            <AppTextarea
              v-model="description"
              :rows="3"
              :placeholder="instances.descriptionPlaceholder"
              :aria-label="panels.description"
              data-test-id="component-description"
              @blur="commitDescription"
            />
          </PanelFieldGroup>
          <PanelFieldGroup :label="instances.documentationLink">
            <AppInput
              v-model="link"
              type="url"
              size="sm"
              tone="panel"
              :placeholder="instances.linkPlaceholder"
              :aria-label="instances.documentationLink"
              data-test-id="component-docs-link"
              @change="commitLink"
            />
          </PanelFieldGroup>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
</template>
