<script setup lang="ts">
/**
 * The selection's status as a header button, where Figma UI3 keeps its Ready for dev toggle
 * (research/figma-design-panel.md at the Forevector root): pressed while the layers have a status,
 * its menu picks one, removes it, or edits the file's statuses. It takes the place of the panel's
 * Status section.
 */
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from 'reka-ui'
import { computed, shallowRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { openStatusesDialog } from '@/app/editor/statuses/dialog'
import { useSelectedStatuses } from '@/app/editor/statuses/selection'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'

const store = useEditorStore()
const messages = useMessages('statuses')
const { eligible, workflow, state, stateId, mixed, hidden, setState, remove } =
  useSelectedStatuses()

const hasStatus = computed(() => stateId.value !== '' || mixed.value)
const label = computed(() =>
  hasStatus.value
    ? `${messages.value.status}: ${state.value?.name ?? messages.value.mixed}`
    : messages.value.addStatus
)

// The statuses dialog opens once the menu has closed and handed focus back.
const editing = shallowRef(false)
function closed() {
  if (!editing.value) return
  editing.value = false
  openStatusesDialog(store)
}

const menuCls = useMenuUI({ content: 'min-w-48', item: 'ps-1 gap-1' })
</script>

<template>
  <AppDropdownMenuRoot v-if="eligible.length > 0 || hasStatus || hidden">
    <DropdownMenuTrigger as-child>
      <IconButton :label="label" toggle :active="hasStatus" data-test-id="fv-status">
        <icon-lucide-flag class="size-3.5" />
      </IconButton>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="end"
        side="bottom"
        :side-offset="4"
        :class="menuCls.content"
        @close-auto-focus="closed"
      >
        <DropdownMenuRadioGroup
          :model-value="stateId"
          @update:model-value="setState(String($event))"
        >
          <DropdownMenuRadioItem
            v-for="entry in workflow.states"
            :key="entry.id"
            :value="entry.id"
            :class="menuCls.item"
            :disabled="eligible.length === 0"
          >
            <span class="flex size-4 shrink-0 items-center justify-center">
              <DropdownMenuItemIndicator class="flex">
                <icon-lucide-check class="size-3.5" />
              </DropdownMenuItemIndicator>
            </span>
            <span class="flex-1">{{ entry.name }}</span>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuItem v-if="hasStatus || hidden" :class="menuCls.item" @select="remove">
          <span class="size-4 shrink-0" />
          <span class="flex-1">{{ messages.removeStatus }}</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator :class="menuCls.separator" />
        <DropdownMenuItem :class="menuCls.item" @select="editing = true">
          <span class="size-4 shrink-0" />
          <span class="flex-1">{{ messages.editStatuses }}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
</template>
