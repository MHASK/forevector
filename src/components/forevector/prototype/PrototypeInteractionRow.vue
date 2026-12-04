<script setup lang="ts">
import { PopoverClose, PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, shallowRef } from 'vue'

import type {
  PrototypeAction,
  PrototypeReaction,
  PrototypeTriggerType,
  SceneNode
} from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { keyCodesOf, keysLabel } from '@/app/forevector/prototype/keys'
import {
  TRIGGER_KINDS,
  actionKind,
  changeTrigger,
  replaceAction,
  triggerWaits
} from '@/app/forevector/prototype/model'
import NumberField from '@/components/inputs/NumberField.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import { useInlineSide } from '@/components/ui/direction/inline-side'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import PanelField from '@/components/ui/panel/PanelField.vue'
import PanelFieldGroup from '@/components/ui/panel/PanelFieldGroup.vue'
import PanelItemRow from '@/components/ui/panel/PanelItemRow.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import { prototypePanelTheme } from '@/theme/forevector/prototype/panel'

import { usePrototypeLabels } from './labels'
import PrototypeActionFields from './PrototypeActionFields.vue'

/**
 * Forevector: an interaction in the Prototype tab, as Figma UI3 lists one: its trigger, then what
 * it does or where it goes; pressing it opens the interaction's details beside the panel, and the
 * minus at its end takes it away.
 */
const { node, reaction, open } = defineProps<{
  node: SceneNode
  reaction: PrototypeReaction
  /** Opens the details at once, as a new interaction does. */
  open?: boolean
}>()
const emit = defineEmits<{
  update: [reaction: PrototypeReaction]
  remove: []
  closed: []
}>()
const store = useEditorStore()
const common = useMessages('common')
const { t, triggers, actions } = usePrototypeLabels()
const ui = tv(prototypePanelTheme)()
const popover = usePopoverUI({ content: 'p-0' })
const side = useInlineSide('start')
const opened = shallowRef(open)

function setOpen(next: boolean) {
  opened.value = next
  if (!next) emit('closed')
}

/** What the interaction does, as its row reads after the trigger. */
const summary = computed(() => {
  void store.state.sceneVersion
  return reaction.actions
    .map((action) => {
      if (action.type === 'NODE') {
        const target = action.destinationId ? store.graph.getNode(action.destinationId) : null
        return target ? target.name : actions.value[action.navigation]
      }
      if (action.type === 'URL') return action.url || actions.value.URL
      return actions.value[actionKind(action)]
    })
    .join(', ')
})
const icon = computed(() => {
  const first = reaction.actions[0]
  return first ? actionKind(first) : 'NAVIGATE'
})

const trigger = computed({
  get: () => reaction.trigger.type,
  set: (type: PrototypeTriggerType) =>
    emit('update', { ...reaction, trigger: changeTrigger(reaction.trigger, type) })
})
const triggerOptions = computed(() =>
  TRIGGER_KINDS.map((value) => ({ value, label: triggers.value[value] }))
)
const delayMs = computed(() => Math.round(reaction.trigger.delay * 1000))
function setDelay(ms: number) {
  emit('update', { ...reaction, trigger: { ...reaction.trigger, delay: Math.max(0, ms) / 1000 } })
}

const recording = shallowRef(false)
function recordKey(event: KeyboardEvent) {
  if (!recording.value) return
  event.preventDefault()
  event.stopPropagation()
  const keyCodes = keyCodesOf(event)
  // A modifier alone waits for the key it is held with.
  if (keyCodes.length === 0 || [16, 17, 18, 91].includes(keyCodes.at(-1) ?? 0)) return
  recording.value = false
  emit('update', { ...reaction, trigger: { ...reaction.trigger, device: 'KEYBOARD', keyCodes } })
}

function updateAction(index: number, action: PrototypeAction) {
  emit(
    'update',
    replaceAction(reaction, index, () => action)
  )
}
</script>

<template>
  <PanelItemRow data-test-id="prototype-interaction">
    <AppPopoverRoot :open="opened" @update:open="setOpen">
      <PopoverTrigger :class="ui.row()" data-test-id="prototype-interaction-row">
        <icon-lucide-arrow-left
          v-if="icon === 'BACK'"
          :class="ui.rowIcon()"
          data-direction="reading"
          aria-hidden="true"
        />
        <icon-lucide-external-link
          v-else-if="icon === 'URL'"
          :class="ui.rowIcon()"
          aria-hidden="true"
        />
        <icon-lucide-layers-2
          v-else-if="icon === 'OVERLAY' || icon === 'SWAP' || icon === 'CLOSE'"
          :class="ui.rowIcon()"
          aria-hidden="true"
        />
        <icon-lucide-arrow-down-to-line
          v-else-if="icon === 'SCROLL_TO'"
          :class="ui.rowIcon()"
          aria-hidden="true"
        />
        <icon-lucide-repeat-2
          v-else-if="icon === 'CHANGE_TO'"
          :class="ui.rowIcon()"
          aria-hidden="true"
        />
        <icon-lucide-arrow-right
          v-else
          :class="ui.rowIcon()"
          data-direction="reading"
          aria-hidden="true"
        />
        <span :class="ui.rowTrigger()">{{ triggers[reaction.trigger.type] }}</span>
        <span :class="ui.rowTarget()">{{ summary }}</span>
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent
          :class="popover.content"
          :side="side"
          align="start"
          :side-offset="8"
          :aria-label="t.interactionDetails"
          data-test-id="prototype-interaction-details"
        >
          <div :class="ui.popover()">
            <div :class="ui.header()">
              <h3 :class="ui.title()">{{ t.interactionDetails }}</h3>
              <PopoverClose as-child>
                <AppButton :aria-label="common.close"><icon-lucide-x class="size-3.5" /></AppButton>
              </PopoverClose>
            </div>
            <div :class="ui.details()">
              <PanelFieldGroup :label="t.trigger">
                <AppSelect
                  v-model="trigger"
                  :label="t.trigger"
                  :options="triggerOptions"
                  data-property="prototype-trigger"
                />
              </PanelFieldGroup>
              <PanelFieldGroup v-if="triggerWaits(reaction.trigger.type)" :label="t.delay">
                <NumberField
                  :model-value="delayMs"
                  :min="0"
                  :step="100"
                  suffix="ms"
                  :aria-label="t.delay"
                  data-property="prototype-trigger-delay"
                  @commit="setDelay"
                >
                  <template #icon><icon-lucide-timer class="size-3.5" /></template>
                </NumberField>
              </PanelFieldGroup>
              <PanelFieldGroup v-if="reaction.trigger.type === 'ON_KEY_DOWN'" :label="t.key">
                <PanelField>
                  <button
                    type="button"
                    :class="ui.input()"
                    class="text-start"
                    data-property="prototype-trigger-key"
                    @click="recording = true"
                    @blur="recording = false"
                    @keydown="recordKey"
                  >
                    {{
                      recording || reaction.trigger.keyCodes.length === 0
                        ? t.pressKey
                        : keysLabel(reaction.trigger.keyCodes)
                    }}
                  </button>
                </PanelField>
              </PanelFieldGroup>
              <PrototypeActionFields
                v-for="(action, index) in reaction.actions"
                :key="index"
                :node="node"
                :action="action"
                @update="updateAction(index, $event)"
              />
            </div>
          </div>
        </PopoverContent>
      </PopoverPortal>
    </AppPopoverRoot>
    <template #rail="{ removeClass }">
      <IconButton
        :class="removeClass"
        :label="t.removeInteraction"
        data-test-id="prototype-remove-interaction"
        @click="emit('remove')"
      >
        <icon-lucide-minus class="size-3.5" />
      </IconButton>
    </template>
  </PanelItemRow>
</template>
