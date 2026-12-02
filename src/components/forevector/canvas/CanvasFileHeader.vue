<script setup lang="ts">
/**
 * The canvas file's header, as Figma UI3's at the top of its left panel: the name, whose chevron
 * opens the file's menu and which renames on double click, the button that folds the panel, and
 * where the file lives underneath. Compact, it is the name alone, for the toolbar while the panel
 * is folded.
 */
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from 'reka-ui'
import { nextTick, shallowRef, useTemplateRef } from 'vue'

import {
  canOpenFolders,
  fileLocation,
  newCanvas,
  openFolder,
  saveLabel,
  saveToFolder
} from '@/app/forevector/canvas/actions'
import { leftOpen } from '@/app/forevector/canvas/layout'
import { editManifest, project } from '@/app/forevector/canvas/state'
import { fvMessages } from '@/app/forevector/messages'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'

const { compact = false } = defineProps<{ compact?: boolean }>()

const t = fvMessages.canvas
const menuCls = useMenuUI({ content: 'min-w-56' })

const renaming = shallowRef(false)
const nameInput = useTemplateRef<HTMLInputElement>('nameInput')

async function startRename() {
  renaming.value = true
  await nextTick()
  nameInput.value?.select()
}

function finishRename(value: string) {
  if (!renaming.value) return
  renaming.value = false
  const title = value.trim()
  if (!title || title === project.value?.manifest.title) return
  editManifest((current) => (current.manifest.title = title))
}
</script>

<template>
  <header
    :class="
      compact ? 'flex items-center gap-1' : 'shrink-0 border-b border-white/[0.07] px-2 pt-3 pb-2.5'
    "
  >
    <div class="flex h-6 min-w-0 items-center gap-1">
      <input
        v-if="renaming"
        ref="nameInput"
        class="min-w-0 flex-1 rounded-[0.3125rem] border border-[#0c8ce9] bg-[#383838] px-1.5 py-0.5 text-[0.8125rem] font-semibold text-white outline-none"
        :value="project?.manifest.title ?? t.untitled"
        :aria-label="t.fileName"
        @keydown.stop
        @keydown.enter="($event.target as HTMLInputElement).blur()"
        @keydown.escape="renaming = false"
        @blur="finishRename(($event.target as HTMLInputElement).value)"
      />
      <AppDropdownMenuRoot v-else>
        <DropdownMenuTrigger
          class="flex min-w-0 cursor-default items-center gap-1 rounded-[0.3125rem] px-1.5 py-0.5 text-[0.8125rem] leading-5 font-semibold text-white outline-none hover:bg-[#383838] data-[state=open]:bg-[#383838]"
          @dblclick="startRename"
        >
          <span class="truncate">{{ project?.manifest.title ?? t.untitled }}</span>
          <icon-lucide-chevron-down class="size-3 shrink-0 text-white/55" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent align="start" :side-offset="4" :class="menuCls.content">
            <DropdownMenuItem v-if="canOpenFolders" :class="menuCls.item" @select="openFolder">
              {{ t.openFolder }}
            </DropdownMenuItem>
            <DropdownMenuItem v-if="canOpenFolders" :class="menuCls.item" @select="saveToFolder">
              {{ t.saveToFolder }}
            </DropdownMenuItem>
            <DropdownMenuItem :class="menuCls.item" @select="newCanvas">
              {{ t.newCanvas }}
            </DropdownMenuItem>
            <DropdownMenuSeparator :class="menuCls.separator" />
            <DropdownMenuItem :class="menuCls.item" @select="startRename">
              {{ t.rename }}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </AppDropdownMenuRoot>
      <template v-if="!compact">
        <div class="flex-1" />
        <IconButton :label="t.hidePanel" @click="leftOpen = false">
          <icon-lucide-panel-left data-direction="reading" class="size-4" />
        </IconButton>
      </template>
      <span v-else class="ms-1 truncate text-[0.6875rem] text-white/40">{{ saveLabel }}</span>
    </div>
    <div
      v-if="!compact"
      class="flex h-5 min-w-0 items-center gap-1.5 px-1.5 text-[0.6875rem] text-white/50"
    >
      <span class="truncate">{{ fileLocation }}</span>
      <span class="shrink-0 rounded-[0.25rem] bg-white/[0.06] px-1 leading-4 text-white/55">
        {{ saveLabel }}
      </span>
    </div>
  </header>
</template>
