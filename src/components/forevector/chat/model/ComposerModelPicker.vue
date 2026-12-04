<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { uniq } from 'es-toolkit'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, shallowRef, useTemplateRef } from 'vue'

import { AI_PROVIDERS, IS_BROWSER } from '@open-pencil/core/constants'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { isConfigured } from '@/app/ai/chat/storage'
import {
  chatAgentChoices,
  chatAgentDefaults,
  chatAgentOptions,
  chatThinkingLevel,
  chooseAgentOption
} from '@/app/ai/chat/thinking'
import {
  aiModelSettings,
  createModelProfileDraft,
  designModelProfile,
  designModelProfiles,
  modelConnection,
  saveModelProfileDraft,
  setModelRoleAssignment
} from '@/app/ai/models'
import { modelProviderName } from '@/app/ai/models/provider-name'
import { thinkingLevelOptions } from '@/app/ai/models/thinking'
import { THINKING_LEVELS, type AIModelProfileId } from '@/app/ai/models/types'
import {
  LOADOUT_ADD_BELOW,
  LOADOUT_CHORD_SLOTS,
  loadoutSlotKey,
  matchesModelQuery,
  modelLoadout,
  modelPickerRows,
  modelRowKey,
  moveRow,
  orderedRows,
  reorderedLoadout,
  resolveLoadout,
  shownLoadout,
  type ModelPickerRow
} from '@/app/forevector/ai/model-catalog'
import { toast } from '@/app/shell/ui'
import { detectUserAgent } from '@/app/tauri/command'
import SetUpAgentButton from '@/components/forevector/ai/SetUpAgentButton.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialog from '@/components/ui/dialog/AppDialog.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import AppCheckbox from '@/components/ui/toggle/AppCheckbox.vue'
import theme from '@/theme/forevector/chat/model-picker'

/**
 * Forevector: the composer's model picker, as Aura's chat picker (`chat/model/ManagerModelPicker.tsx`
 * over `ui/model-picker.tsx`): one menu of every model the chat can run on, each agent and each
 * model of each key set up. The loadout leads with ⌘1 to ⌘5 (only in the composer that has focus),
 * rows reorder by dragging or Alt+↑/↓, "Add models" chooses which show, and the model's Effort sits
 * under the list (⌘⇧/ steps through it). A pick makes the model the one the chat runs, saving a
 * catalog model as a model of its own the first time. With nothing set up there is nothing to pick,
 * and the picker becomes the way to set one up.
 */
const { disabled = false } = defineProps<{ disabled?: boolean }>()

const t = useMessages('ai/connect')
const ai = useMessages('ai')
const ui = tv(theme)()

const rows = computed(() =>
  modelPickerRows({
    profiles: designModelProfiles(),
    connections: aiModelSettings.value.connections,
    providerName: modelProviderName
  })
)
const empty = computed(() => !isConfigured.value || rows.value.length === 0)

const selected = computed<ModelPickerRow | null>(() => {
  const profile = designModelProfile.value
  if (!profile) return null
  return rows.value.find((row) => row.profileId === profile.id) ?? null
})

const loadout = computed(() => resolveLoadout(modelLoadout.value, rows.value))
const ordered = computed(() => orderedRows(rows.value, loadout.value))

const query = shallowRef('')
/** The rows the menu lists: the loadout and the chosen one, or every row without a loadout. */
const visible = computed(() =>
  ordered.value.filter(
    (row) =>
      (!loadout.value.length || loadout.value.includes(row.id) || row.id === selected.value?.id) &&
      matchesModelQuery(row, query.value)
  )
)

const mac = IS_BROWSER && detectUserAgent().includes('Mac')
function chord(row: ModelPickerRow): string | null {
  const index = loadout.value.indexOf(row.id)
  if (index === -1 || index >= LOADOUT_CHORD_SLOTS) return null
  return mac ? `⌘${index + 1}` : `Ctrl+${index + 1}`
}
const cycleChord = mac ? '⌘⇧/' : 'Ctrl+Shift+/'

/**
 * Effort: the thinking level of a model Tomadora runs itself, or the levels a coding agent offers
 * (its `thought_level`), as Aura's picker carries each agent's own.
 */
const agentEffort = computed(() => {
  if (!selected.value?.agent) return null
  const offered = chatAgentOptions.value?.thought_level
  if (!offered?.values.length) return null
  const current = chatAgentChoices.value.thought_level || offered.current
  return {
    options: offered.values.map((value) => ({ value: value.id, label: value.name })),
    current,
    own: chatAgentDefaults.value.thought_level
  }
})
const efforts = computed<{ value: string; label: string }[]>(() => {
  if (agentEffort.value) return agentEffort.value.options
  return selected.value && !selected.value.agent ? thinkingLevelOptions(ai.value) : []
})
const effort = computed(() => agentEffort.value?.current ?? chatThinkingLevel.value)
const effortName = computed(
  () => efforts.value.find((option) => option.value === effort.value)?.label ?? effort.value
)
/** Beside the name once it differs from the model's own, which says enough on its own. */
const effortLabel = computed(() => {
  if (!efforts.value.length) return ''
  if (agentEffort.value)
    return agentEffort.value.current === agentEffort.value.own ? '' : effortName.value
  return chatThinkingLevel.value === 'default' ? '' : effortName.value
})
function setEffort(value: string): void {
  if (agentEffort.value) {
    chooseAgentOption('thought_level', value)
    return
  }
  const level = THINKING_LEVELS.find((candidate) => candidate === value)
  if (level) chatThinkingLevel.value = level
}
function cycleEffort(): void {
  const options = efforts.value
  if (!options.length) return
  const index = options.findIndex((option) => option.value === effort.value)
  setEffort(options[(index + 1) % options.length].value)
}

/** Saves a catalog model as a model of its own, the first time it is picked. */
function profileFor(row: ModelPickerRow, modelID = row.modelID, name = row.name): AIModelProfileId {
  if (row.profileId && modelID === row.modelID) return row.profileId
  const connection = modelConnection(row.connectionId)
  if (!connection) throw new Error('The connection is gone')
  const existing = designModelProfiles().find(
    (profile) =>
      profile.connectionId === connection.id &&
      modelRowKey(connection.id, profile.customModelID || profile.modelID) ===
        modelRowKey(connection.id, modelID)
  )
  if (existing) return existing.id
  const model = AI_PROVIDERS.find((provider) => provider.id === connection.providerID)?.models.find(
    (candidate) => candidate.id === modelID
  )
  const profile = saveModelProfileDraft({
    ...createModelProfileDraft(),
    profileId: null,
    sourceConnectionId: connection.id,
    providerID: connection.providerID,
    name,
    modelID: model ? modelID : '',
    customModelID: model ? '' : modelID,
    customBaseURL: connection.customBaseURL,
    customAPIType: connection.customAPIType,
    cloudWorkspaceId: connection.cloudWorkspaceId,
    thinkingLevel: 'default',
    agentChoices: {},
    capabilities: model?.capabilities ? [...model.capabilities] : ['tools']
  })
  return profile.id
}

function pick(row: ModelPickerRow, modelID?: string): void {
  try {
    setModelRoleAssignment('design', profileFor(row, modelID, modelID))
  } catch {
    // The earlier model stays: this one could not be saved.
    toast.error(t.value.switchFailed)
  }
}

/** "Use {id}": a model the search names that no row lists, on the chosen model's key. */
const custom = computed(() => {
  const id = query.value.trim()
  const row = selected.value
  if (!id || !row || row.agent || rows.value.some((candidate) => candidate.modelID === id)) {
    return null
  }
  return { id, row }
})

// Drag to reorder, by pointer: the desktop web view never delivers an HTML5 drop. A press that
// does not travel is still a press, so it picks the model.
const dragFrom = shallowRef<string | null>(null)
let dragged = false
function reorder(ids: string[]): void {
  modelLoadout.value = reorderedLoadout(modelLoadout.value, ids)
}
function move(from: string, to: string): void {
  reorder(
    moveRow(
      ordered.value.map((row) => row.id),
      from,
      to
    )
  )
}
function reorderable(row: ModelPickerRow): boolean {
  return !loadout.value.length || loadout.value.includes(row.id)
}
function dragStart(row: ModelPickerRow, event: PointerEvent): void {
  if (event.button !== 0 || !reorderable(row)) return
  dragFrom.value = row.id
  dragged = false
}
function dragOver(row: ModelPickerRow): void {
  const from = dragFrom.value
  if (!from || from === row.id || !reorderable(row)) return
  dragged = true
  move(from, row.id)
}
useEventListener(IS_BROWSER ? window : null, 'pointerup', () => {
  dragFrom.value = null
})

function select(row: ModelPickerRow, event: Event): void {
  if (dragged) {
    dragged = false
    event.preventDefault()
    return
  }
  pick(row)
}

function nudge(row: ModelPickerRow, event: KeyboardEvent): void {
  if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
  event.preventDefault()
  event.stopPropagation()
  const index = visible.value.indexOf(row) + (event.key === 'ArrowUp' ? -1 : 1)
  const target = visible.value.at(index)
  if (index >= 0 && target) move(row.id, target.id)
}

const open = shallowRef(false)
const manage = shallowRef(false)
let openingManager = false
const search = useTemplateRef<HTMLInputElement>('search')
const panel = useTemplateRef<InstanceType<typeof DropdownMenuContent>>('panel')
const root = useTemplateRef<HTMLElement>('root')

function panelElement(): HTMLElement | null {
  const element: unknown = panel.value?.$el
  return element instanceof HTMLElement ? element : null
}

function searchKey(event: KeyboardEvent): void {
  if (event.key !== 'Escape' && event.key !== 'Tab') event.stopPropagation()
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    panelElement()?.querySelector<HTMLElement>('[role="menuitem"]:not([data-disabled])')?.focus()
  }
}
function panelKey(event: KeyboardEvent): void {
  if (
    event.key === 'ArrowUp' &&
    document.activeElement === panelElement()?.querySelector('[role="menuitem"]')
  ) {
    event.preventDefault()
    search.value?.focus()
  }
}
function editModels(): void {
  openingManager = true
}
function closed(event: Event): void {
  query.value = ''
  if (!openingManager) return
  openingManager = false
  event.preventDefault()
  manage.value = true
}

// "Add models": which rows the menu shows. Every row checks while there is no loadout.
const filter = shallowRef('')
const managerRows = computed(() =>
  ordered.value.filter((row) => matchesModelQuery(row, filter.value))
)
function shows(row: ModelPickerRow): boolean {
  return row.id === selected.value?.id || !loadout.value.length || loadout.value.includes(row.id)
}
function setShown(row: ModelPickerRow, shown: boolean): void {
  const current = loadout.value.length ? loadout.value : ordered.value.map((entry) => entry.id)
  const ids = shown ? uniq([...current, row.id]) : current.filter((id) => id !== row.id)
  modelLoadout.value = shownLoadout(modelLoadout.value, ids, rows.value)
}

// ⌘1…⌘5 pick that slot of the loadout, and ⌘⇧/ steps Effort, without opening anything, but only
// in the composer that holds the focus, since several chats can be mounted.
useEventListener(IS_BROWSER ? window : null, 'keydown', (event: KeyboardEvent) => {
  if (disabled || empty.value || !(event.metaKey || event.ctrlKey) || event.altKey) return
  const composer = root.value?.closest('[data-slot="chat-composer"]')
  if (!composer?.contains(document.activeElement)) return
  if (event.shiftKey && (event.key === '/' || event.key === '?')) {
    if (!efforts.value.length) return
    event.preventDefault()
    cycleEffort()
    return
  }
  if (event.shiftKey || !/^[1-9]$/.test(event.key)) return
  const key = loadoutSlotKey(loadout.value, Number(event.key))
  const row = key ? rows.value.find((candidate) => candidate.id === key) : undefined
  if (!row) return
  event.preventDefault()
  event.stopPropagation()
  pick(row)
  toast.info(t.value.modelSwitched({ name: row.name }))
})

const triggerLabel = computed(() => {
  const name = selected.value?.name ?? t.value.chooseModel
  return t.value.changeModel({ name: effortLabel.value ? `${name} · ${effortLabel.value}` : name })
})
</script>

<template>
  <span ref="root" class="contents" data-test-id="composer-model-picker">
    <SetUpAgentButton v-if="empty" :disabled="disabled" />
    <AppDropdownMenuRoot v-else v-model:open="open" :modal="false">
      <DropdownMenuTrigger as-child :disabled="disabled">
        <AppButton
          variant="ghost"
          size="sm"
          :class="ui.trigger()"
          :aria-label="triggerLabel"
          data-test-id="composer-model-trigger"
        >
          <span :class="ui.triggerName()">{{ selected?.name ?? t.chooseModel }}</span>
          <small v-if="effortLabel" :class="ui.triggerEffort()">{{ effortLabel }}</small>
          <icon-lucide-chevron-down :class="ui.triggerChevron()" aria-hidden="true" />
        </AppButton>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent
          ref="panel"
          :class="ui.content()"
          side="top"
          align="start"
          :side-offset="6"
          data-test-id="composer-model-menu"
          @close-auto-focus="closed"
          @keydown="panelKey"
        >
          <div :class="ui.surface()">
            <div :class="ui.search()">
              <icon-lucide-search aria-hidden="true" />
              <input
                ref="search"
                v-model="query"
                autofocus
                :class="ui.searchInput()"
                :placeholder="t.searchModels"
                :aria-label="t.searchModels"
                data-test-id="composer-model-search"
                @keydown="searchKey"
              />
            </div>
            <div :class="ui.options()">
              <DropdownMenuItem
                v-for="row in visible"
                :key="row.id"
                :class="ui.option()"
                :data-dragging="dragFrom === row.id || undefined"
                v-test-id="`composer-model-${row.id}`"
                @pointerdown="dragStart(row, $event)"
                @pointerenter="dragOver(row)"
                @keydown="nudge(row, $event)"
                @select="select(row, $event)"
              >
                <icon-lucide-grip-vertical v-if="reorderable(row)" :class="ui.grip()" />
                <span v-else :class="ui.gripSpacer()" />
                <span :class="ui.name()">
                  <span :class="ui.nameText()">{{ row.name }}</span>
                  <small :class="ui.note()">{{ row.provider }}</small>
                </span>
                <icon-lucide-check v-if="row.id === selected?.id" :class="ui.check()" />
                <small v-else-if="chord(row)" :class="ui.end()">{{ chord(row) }}</small>
              </DropdownMenuItem>
              <DropdownMenuItem
                v-if="custom"
                :class="ui.option()"
                @select="pick(custom.row, custom.id)"
              >
                <span :class="ui.gripSpacer()" />
                <icon-lucide-corner-down-left class="size-4 shrink-0" aria-hidden="true" />
                <span :class="ui.name()">{{ t.useCustom({ id: custom.id }) }}</span>
              </DropdownMenuItem>
              <div v-else-if="!visible.length" :class="ui.empty()">{{ t.noModels }}</div>
            </div>
            <DropdownMenuItem
              v-if="loadout.length < LOADOUT_ADD_BELOW"
              :class="ui.add()"
              data-test-id="composer-model-add"
              @select="editModels"
            >
              <icon-lucide-plus aria-hidden="true" />
              <span :class="ui.addLabel()">{{ t.addModels }}</span>
              <icon-lucide-arrow-up-right aria-hidden="true" />
            </DropdownMenuItem>
            <template v-if="efforts.length">
              <DropdownMenuSeparator :class="ui.separator()" />
              <DropdownMenuSub>
                <DropdownMenuSubTrigger
                  :class="ui.subTrigger()"
                  data-test-id="composer-model-effort"
                >
                  {{ t.effort }}
                  <span :class="ui.subValue()">
                    {{ effortName }}
                  </span>
                </DropdownMenuSubTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuSubContent :class="ui.subContent()" :side-offset="6">
                    <DropdownMenuItem
                      v-for="option in efforts"
                      :key="option.value"
                      :class="ui.subItem()"
                      @select="
                        (event: Event) => {
                          event.preventDefault()
                          setEffort(option.value)
                        }
                      "
                    >
                      <span>{{ option.label }}</span>
                      <icon-lucide-check v-if="option.value === effort" />
                    </DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuPortal>
              </DropdownMenuSub>
            </template>
          </div>
          <div :class="ui.footer()">
            <DropdownMenuItem :class="ui.footerItem()" @select="editModels">
              <icon-lucide-settings aria-hidden="true" />
              {{ t.edit }}
            </DropdownMenuItem>
            <span v-if="efforts.length" :class="ui.footerHint()">
              <kbd :class="ui.kbd()">{{ cycleChord }}</kbd>
              {{ t.cycleEffort }}
            </span>
          </div>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>

    <AppDialog
      v-model:open="manage"
      :heading="t.addModels"
      :description="t.addModelsDescription"
      size="md"
      data-test-id="composer-model-manager"
    >
      <AppInput
        v-model="filter"
        size="md"
        :aria-label="t.filterModels"
        :placeholder="t.filterModels"
      />
      <div :class="ui.managerList()">
        <label v-for="row in managerRows" :key="row.id" :class="ui.managerRow()">
          <AppCheckbox
            :model-value="shows(row)"
            :disabled="row.id === selected?.id"
            :ariaLabelledby="`composer-model-manager-${row.id}`"
            @update:model-value="setShown(row, $event === true)"
          />
          <span :id="`composer-model-manager-${row.id}`">
            {{ row.name }}
            <small :class="ui.managerProvider()">{{ row.provider }}</small>
          </span>
        </label>
      </div>
    </AppDialog>
  </span>
</template>
