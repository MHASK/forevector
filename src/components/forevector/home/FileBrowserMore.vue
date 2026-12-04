<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuTrigger,
  PopoverAnchor,
  PopoverContent,
  PopoverPortal
} from 'reka-ui'
import { ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useJoinRoom } from '@/app/collab/join'
import { showOpenURLDialog } from '@/app/document/io/url/dialog'
import { openFileDialog } from '@/app/shell/menu/use'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'

import { fileBrowser } from './ui'

/**
 * Forevector: the header's More pill, as Figma's: what Home offers besides creating, which is
 * importing files into the place Home shows, opening a file or a web page by its address, and
 * joining someone's room by its link or ID, a prototype link among them.
 */
const emit = defineEmits<{ import: [] }>()
const files = useMessages('files')
const menu = useMessages('menu')
const collaboration = useMessages('collaboration')
const ui = fileBrowser()
const menuUI = useMenuUI({ content: 'min-w-40', item: 'justify-start gap-2' })
const popoverUI = usePopoverUI({ content: 'z-50 flex w-80 flex-col gap-2 p-3' })
const joinRoomFromInput = useJoinRoom()
const ERROR_ID = 'home-join-room-error'

const joining = ref(false)
/** Join room was chosen, so the room's field opens once the menu has closed. */
const joinChosen = ref(false)
const input = ref('')
const invalid = ref(false)

/** Open from URL was chosen, so its dialog opens once the menu has closed. */
const urlChosen = ref(false)

function openJoinAfterMenu(event: Event) {
  if (urlChosen.value) {
    urlChosen.value = false
    event.preventDefault()
    showOpenURLDialog()
    return
  }
  if (!joinChosen.value) return
  joinChosen.value = false
  // The field takes focus, rather than the pill the menu would hand it back to.
  event.preventDefault()
  input.value = ''
  invalid.value = false
  joining.value = true
}

function join() {
  if (!joinRoomFromInput(input.value)) {
    invalid.value = true
    return
  }
  input.value = ''
  invalid.value = false
  joining.value = false
}
</script>

<template>
  <AppPopoverRoot v-model:open="joining">
    <PopoverAnchor as="div" class="flex shrink-0">
      <AppDropdownMenuRoot>
        <DropdownMenuTrigger :class="ui.pill()" data-test-id="home-more">
          {{ files.createMore }}
          <icon-lucide-chevron-down :class="ui.pillChevron()" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent
            align="end"
            :side-offset="4"
            :class="menuUI.content"
            @close-auto-focus="openJoinAfterMenu"
          >
            <DropdownMenuItem
              :class="menuUI.item"
              data-test-id="home-import"
              @select="emit('import')"
            >
              <icon-lucide-import :class="menuUI.icon" />
              {{ files.importLabel }}
            </DropdownMenuItem>
            <DropdownMenuItem
              :class="menuUI.item"
              data-test-id="home-open-file"
              @select="openFileDialog"
            >
              <icon-lucide-folder-open :class="menuUI.icon" />
              {{ menu.open }}
            </DropdownMenuItem>
            <DropdownMenuItem
              :class="menuUI.item"
              data-test-id="home-open-url"
              @select="urlChosen = true"
            >
              <icon-lucide-globe :class="menuUI.icon" />
              {{ menu.openURL }}
            </DropdownMenuItem>
            <DropdownMenuItem
              :class="menuUI.item"
              data-test-id="home-join-room"
              @select="joinChosen = true"
            >
              <icon-lucide-users :class="menuUI.icon" />
              {{ collaboration.joinRoomEllipsis }}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </AppDropdownMenuRoot>
    </PopoverAnchor>
    <PopoverPortal>
      <PopoverContent
        :class="popoverUI.content"
        :side-offset="8"
        align="end"
        data-test-id="home-join-room-popover"
      >
        <p class="text-xs text-muted">{{ collaboration.joinRoomDescription }}</p>
        <div class="flex items-center gap-1.5">
          <AppInput
            v-model="input"
            autofocus
            data-test-id="home-join-room-input"
            class="min-w-0 flex-1"
            :placeholder="collaboration.pasteRoomLinkOrId"
            :aria-label="collaboration.pasteRoomLinkOrId"
            :state="invalid ? 'invalid' : 'idle'"
            :aria-invalid="invalid"
            :aria-describedby="invalid ? ERROR_ID : undefined"
            @update:model-value="invalid = false"
            @enter="join"
          />
          <AppButton
            color="primary"
            variant="solid"
            data-test-id="home-join-room-submit"
            :disabled="!input.trim()"
            @click="join"
          >
            {{ collaboration.join }}
          </AppButton>
        </div>
        <p v-if="invalid" :id="ERROR_ID" class="text-xs text-error" role="alert">
          {{ collaboration.invalidRoomLink }}
        </p>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
</template>
