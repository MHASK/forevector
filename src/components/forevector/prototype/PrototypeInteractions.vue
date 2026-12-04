<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { shallowRef } from 'vue'

import type { PrototypeReaction, SceneNode } from '@open-pencil/scene-graph'

import { useEditorStore } from '@/app/editor/active-store'
import { editPrototype } from '@/app/forevector/prototype/edit'
import { newReaction, replaceReaction } from '@/app/forevector/prototype/model'
import IconButton from '@/components/ui/button/IconButton.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'
import { prototypePanelTheme } from '@/theme/forevector/prototype/panel'

import { usePrototypeLabels } from './labels'
import PrototypeInteractionRow from './PrototypeInteractionRow.vue'

/**
 * Forevector: the selected layer's interactions, as Figma UI3's Interactions section: a row for
 * each, the plus adding one whose details open at once.
 */
const { node } = defineProps<{ node: SceneNode }>()
const store = useEditorStore()
const { t } = usePrototypeLabels()
const ui = tv(prototypePanelTheme)()
/** The interaction just added, whose details open as its row appears. */
const added = shallowRef<string | null>(null)

function save(reactions: PrototypeReaction[], label: string) {
  editPrototype(store, node.id, { reactions }, label)
}

function add() {
  const reaction = newReaction()
  added.value = reaction.id
  save([...node.reactions, reaction], t.value.addInteraction)
}

function update(reaction: PrototypeReaction) {
  save(
    replaceReaction(node.reactions, reaction.id, () => reaction),
    t.value.interactionDetails
  )
}

function remove(id: string) {
  save(
    node.reactions.filter((reaction) => reaction.id !== id),
    t.value.removeInteraction
  )
}
</script>

<template>
  <PanelSection
    :label="t.interactions"
    :empty="node.reactions.length === 0"
    data-test-id="prototype-interactions"
  >
    <template #actions>
      <IconButton :label="t.addInteraction" data-test-id="prototype-add-interaction" @click="add">
        <icon-lucide-plus class="size-3.5" />
      </IconButton>
    </template>
    <div v-if="node.reactions.length > 0" :class="ui.list()">
      <PrototypeInteractionRow
        v-for="reaction in node.reactions"
        :key="reaction.id"
        :node="node"
        :reaction="reaction"
        :open="added === reaction.id"
        @update="update"
        @remove="remove(reaction.id)"
        @closed="added = null"
      />
    </div>
  </PanelSection>
</template>
