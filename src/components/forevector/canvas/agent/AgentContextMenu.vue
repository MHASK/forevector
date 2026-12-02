<script setup lang="ts">
/**
 * The prompt box's + menu: what goes with the request and who does it. The selection, once
 * removed, comes back from here; Agent and Work pick the CLI for each kind of work, as a design
 * chat's model and effort do; then the agent settings, and the bridge's command while none runs.
 */
import { useClipboard } from '@vueuse/core'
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

import { AGENTS, TASK_KINDS, TASK_LABELS } from '@/app/forevector/canvas/brand/agents'
import {
  askKind,
  bridge,
  bridgeCommand,
  installedVersion,
  selectionTarget,
  withSelection
} from '@/app/forevector/canvas/brand/ask'
import { agentFor, pickAgent } from '@/app/forevector/canvas/brand/runs'
import { AGENT_IDS } from '@/app/forevector/canvas/brand/schema'
import { leftView } from '@/app/forevector/canvas/layout'
import { settingsPage } from '@/app/forevector/canvas/settings'
import { fvMessages } from '@/app/forevector/messages'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import Tip from '@/components/ui/overlay/Tip.vue'

import { AGENT_ICON_BUTTON } from './agent-ui'

const t = fvMessages.agent
const menu = useMenuUI({ content: 'w-56' })
const subTrigger = [menu.subTrigger, 'data-[highlighted]:bg-hover data-[state=open]:bg-hover']
const { copy } = useClipboard()

function openSettings() {
  settingsPage.value = 'agents'
  leftView.value = 'settings'
}
</script>

<template>
  <AppDropdownMenuRoot>
    <Tip as-child :label="t.addContext">
      <DropdownMenuTrigger :class="AGENT_ICON_BUTTON" :aria-label="t.addContext">
        <icon-lucide-plus class="size-4" />
      </DropdownMenuTrigger>
    </Tip>
    <DropdownMenuPortal>
      <DropdownMenuContent align="start" side="top" :side-offset="8" :class="menu.content">
        <template v-if="selectionTarget && !withSelection">
          <DropdownMenuItem :class="menu.item" @select="withSelection = true">
            {{ t.selection }}
          </DropdownMenuItem>
          <DropdownMenuSeparator :class="menu.separator" />
        </template>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger :class="subTrigger">
            <span class="flex-1">{{ t.agent }}</span>
            <span class="text-muted">{{ AGENTS[agentFor(askKind)].name }}</span>
            <icon-lucide-chevron-right data-direction="reading" :class="menu.icon" />
          </DropdownMenuSubTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent :side-offset="4" :class="menu.content">
              <DropdownMenuItem
                v-for="id in AGENT_IDS"
                :key="id"
                :class="menu.item"
                @select="pickAgent(askKind, id)"
              >
                <span class="flex min-w-0 flex-1 flex-col">
                  <span>{{ AGENTS[id].name }}</span>
                  <span class="text-muted">
                    {{ bridge ? (installedVersion(id) ?? t.notInstalled) : t.copiesCommand }}
                  </span>
                </span>
                <icon-lucide-check v-if="id === agentFor(askKind)" class="size-3.5 shrink-0" />
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger :class="subTrigger">
            <span class="flex-1">{{ t.work }}</span>
            <span class="text-muted">{{ TASK_LABELS[askKind] }}</span>
            <icon-lucide-chevron-right data-direction="reading" :class="menu.icon" />
          </DropdownMenuSubTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent :side-offset="4" :class="menu.content">
              <DropdownMenuItem
                v-for="kind in TASK_KINDS"
                :key="kind"
                :class="menu.item"
                @select="askKind = kind"
              >
                {{ TASK_LABELS[kind] }}
                <icon-lucide-check v-if="kind === askKind" class="size-3.5" />
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
        <DropdownMenuSeparator :class="menu.separator" />
        <DropdownMenuItem :class="menu.item" @select="openSettings">
          {{ t.settings }}
        </DropdownMenuItem>
        <DropdownMenuItem v-if="!bridge" :class="menu.item" @select="copy(bridgeCommand)">
          {{ t.bridgeCommand }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
</template>
