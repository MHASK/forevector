<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { PrototypeFlowStart, SceneNode } from '@open-pencil/scene-graph'

import { useEditorStore } from '@/app/editor/active-store'
import { editPrototype } from '@/app/forevector/prototype/edit'
import { flowsOn, nextFlowPosition, pageOf } from '@/app/forevector/prototype/model'
import IconButton from '@/components/ui/button/IconButton.vue'
import PanelFieldGroup from '@/components/ui/panel/PanelFieldGroup.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'
import { prototypePanelTheme } from '@/theme/forevector/prototype/panel'

import { usePrototypeLabels } from './labels'
import PrototypeTextField from './PrototypeTextField.vue'

/**
 * Forevector: a top-level frame's flow starting point, as Figma UI3's Flow starting point
 * section: the plus starts a flow from the frame, named after the page's flows so far; its name
 * and description show in the player.
 */
const { node } = defineProps<{ node: SceneNode }>()
const store = useEditorStore()
const { t } = usePrototypeLabels()
const ui = tv(prototypePanelTheme)()
const flow = computed(() => node.flowStartingPoint)

function set(next: PrototypeFlowStart | null, label: string) {
  editPrototype(store, node.id, { flowStartingPoint: next }, label)
}

function add() {
  const page = pageOf(store.graph, node.id)
  const flows = page ? flowsOn(store.graph, page.id) : []
  set(
    {
      name: t.value.newFlowName({ number: String(flows.length + 1) }),
      description: '',
      position: nextFlowPosition(flows.map((frame) => frame.flowStartingPoint?.position ?? ''))
    },
    t.value.addFlow
  )
}
</script>

<template>
  <PanelSection :label="t.flowStart" :empty="!flow" data-test-id="prototype-flow-start">
    <template #actions>
      <IconButton
        v-if="flow"
        :label="t.removeFlow"
        data-test-id="prototype-remove-flow"
        @click="set(null, t.removeFlow)"
      >
        <icon-lucide-minus class="size-3.5" />
      </IconButton>
      <IconButton v-else :label="t.addFlow" data-test-id="prototype-add-flow" @click="add">
        <icon-lucide-plus class="size-3.5" />
      </IconButton>
    </template>
    <div v-if="flow" :class="ui.details({ class: 'p-0' })">
      <PanelFieldGroup :label="t.flowName">
        <PrototypeTextField
          :value="flow.name"
          :label="t.flowName"
          data-property="prototype-flow-name"
          @commit="set({ ...flow, name: $event.trim() || flow.name }, t.flowName)"
        />
      </PanelFieldGroup>
      <PanelFieldGroup :label="t.flowDescription">
        <PrototypeTextField
          :value="flow.description"
          :label="t.flowDescription"
          data-property="prototype-flow-description"
          @commit="set({ ...flow, description: $event }, t.flowDescription)"
        />
      </PanelFieldGroup>
    </div>
  </PanelSection>
</template>
