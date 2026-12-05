<!--
  The workspace switcher at the top of the file browser's sidebar, which holds the
  account too, as Figma's file browser keeps both in its top row. It shows the workspace Home's
  sidebar shows (`current`: a workspace's id, or this device), drawn as Aura's account switcher
  (`AppNavigationAccount`, app-navigation.tsx:163-182): a letter, the name, and a chevron opening
  its menu. The menu lists the person's own workspaces and this device to choose from, makes a new
  workspace, holds what Cloud offers for the chosen one (the `menu` slot), then the account:
  Settings, the server's account pages, another server, and signing out. Signed out it offers to
  sign in, and in a build without Cloud it holds this device and Settings alone.
-->
<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemIndicator,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  type AcceptableValue
} from 'reka-ui'
import { computed } from 'vue'

import { useMessages } from '@onnich/vue/i18n'
import { vTestId } from '@onnich/vue/testing'

import { switcherEntries } from '@/app/forevector/home/workspace'
import { openSettingsDialog } from '@/app/settings/dialog'
import type { HomeCloudAccount } from '@/components/home/cloud/types'
import AccountAvatar from '@/components/presence/AccountAvatar.vue'
import AppSkeleton from '@/components/ui/feedback/AppSkeleton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menu } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'
import Tip from '@/components/ui/overlay/Tip.vue'

import { fileBrowser } from './ui'

const {
  current,
  account = null,
  workspaces = [],
  cloud = true,
  checking = false
} = defineProps<{
  current: string
  account?: HomeCloudAccount | null
  workspaces?: readonly { id: string; name: string; attention?: boolean; public?: boolean }[]
  cloud?: boolean
  checking?: boolean
}>()

const emit = defineEmits<{
  switch: [id: string]
  connect: []
  openAccount: []
  switchServer: []
  newWorkspace: []
  signOut: []
}>()

const ui = fileBrowser()
const menuUI = menu()
const t = useMessages('cloud/editor')
const files = useMessages('files')
const settings = useMessages('settings')

const entries = computed(() => switcherEntries(workspaces))
const shown = computed(
  () => workspaces.find((workspace) => workspace.id === current && !workspace.public) ?? null
)
const name = computed(() => shown.value?.name ?? files.value.thisDevice)
const initial = computed(() => Array.from(name.value.trim())[0]?.toLocaleUpperCase() ?? '')
const label = computed(() =>
  account ? t.value.homeSwitcher({ workspace: name.value, email: account.email }) : undefined
)
const option = computed(() => menuUI.item({ justify: 'start', class: ui.switcherOption() }))
const action = computed(() => menuUI.item({ justify: 'start' }))

function pick(value: AcceptableValue) {
  if (typeof value === 'string' && value !== current) emit('switch', value)
}
</script>

<template>
  <div :class="ui.switcher()">
    <div
      v-if="cloud && checking"
      :class="ui.switcherTrigger()"
      role="status"
      :aria-label="t.checkingServer"
    >
      <AppSkeleton class="size-4 shrink-0 rounded-full" />
      <AppSkeleton class="w-24" />
    </div>
    <AppDropdownMenuRoot v-else :modal="false">
      <DropdownMenuTrigger
        :class="ui.switcherTrigger()"
        :aria-label="label"
        data-test-id="home-switcher"
      >
        <span :class="ui.switcherMark()" aria-hidden="true">
          <template v-if="shown">{{ initial }}</template>
          <icon-lucide-monitor v-else :class="ui.switcherDevice()" />
        </span>
        <span :class="ui.switcherName()">{{ name }}</span>
        <Tip v-if="shown?.attention" :label="t.homeAttentionTip">
          <icon-lucide-git-compare-arrows
            :class="ui.attention()"
            role="img"
            :aria-label="t.homeNeedsAttention"
          />
        </Tip>
        <icon-lucide-chevron-down :class="ui.switcherChevron()" />
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent
          side="bottom"
          align="start"
          :side-offset="4"
          :class="[menuUI.content(), ui.switcherMenu()]"
          data-test-id="home-switcher-menu"
        >
          <MenuScrollArea>
            <DropdownMenuRadioGroup :model-value="current" @update:model-value="pick">
              <DropdownMenuRadioItem
                v-for="entry in entries"
                :key="entry.id"
                :value="entry.id"
                :class="option"
                v-test-id="`home-switcher-${entry.kind === 'device' ? 'device' : entry.id}`"
              >
                <DropdownMenuItemIndicator :class="ui.switcherCheck()">
                  <icon-lucide-check :class="menuUI.icon()" />
                </DropdownMenuItemIndicator>
                <span :class="ui.switcherOptionName()">{{
                  entry.kind === 'device' ? files.thisDevice : entry.workspace.name
                }}</span>
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator :class="menuUI.separator()" />
            <template v-if="cloud && account">
              <DropdownMenuItem
                :class="action"
                data-test-id="home-new-workspace"
                @select="emit('newWorkspace')"
              >
                <icon-lucide-plus :class="menuUI.icon()" />
                {{ t.homeNewWorkspace }}
              </DropdownMenuItem>
              <slot name="menu" />
              <DropdownMenuSeparator :class="menuUI.separator()" />
              <DropdownMenuLabel :class="[menuUI.label(), ui.switcherAccount()]">
                <AccountAvatar :id="account.id" :name="account.name" :image="account.image" />
                <span :class="ui.switcherAccountText()">
                  <span :class="ui.switcherAccountName()">{{ account.name }}</span>
                  <span :class="ui.switcherAccountDetail()">{{ account.email }}</span>
                  <span :class="ui.switcherAccountDetail()">{{ account.host }}</span>
                </span>
              </DropdownMenuLabel>
              <DropdownMenuItem :class="action" @select="openSettingsDialog()">
                <icon-lucide-settings :class="menuUI.icon()" />
                {{ settings.title }}
              </DropdownMenuItem>
              <DropdownMenuItem :class="action" @select="emit('openAccount')">
                <icon-lucide-external-link :class="menuUI.icon()" />
                {{ t.homeAccountSettings }}
              </DropdownMenuItem>
              <DropdownMenuItem :class="action" @select="emit('switchServer')">
                <icon-lucide-server :class="menuUI.icon()" />
                {{ t.homeConnectAnotherServer }}
              </DropdownMenuItem>
              <DropdownMenuSeparator :class="menuUI.separator()" />
              <DropdownMenuItem :class="action" @select="emit('signOut')">
                <icon-lucide-log-out :class="menuUI.icon()" />
                {{ t.signOut }}
              </DropdownMenuItem>
            </template>
            <template v-else>
              <DropdownMenuItem
                v-if="cloud"
                :class="action"
                data-test-id="home-sign-in-menu"
                @select="emit('connect')"
              >
                <icon-lucide-log-in :class="menuUI.icon()" data-direction="reading" />
                {{ t.homeSignIn }}
              </DropdownMenuItem>
              <DropdownMenuItem :class="action" @select="openSettingsDialog()">
                <icon-lucide-settings :class="menuUI.icon()" />
                {{ settings.title }}
              </DropdownMenuItem>
            </template>
          </MenuScrollArea>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>
  </div>
</template>
