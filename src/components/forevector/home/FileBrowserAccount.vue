<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from 'reka-ui'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { openSettingsDialog } from '@/app/settings/dialog'
import type { HomeCloudAccount } from '@/components/home/cloud/types'
import AccountAvatar from '@/components/presence/AccountAvatar.vue'
import AppSkeleton from '@/components/ui/feedback/AppSkeleton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menu } from '@/components/ui/menu/menu'

import { fileBrowser } from './ui'

/**
 * Forevector: the account row at the top of the file browser's sidebar, as Figma's place for it,
 * drawn as Aura's account switcher (`AppNavigationAccount`, app-navigation.tsx:163-182): the
 * account's letter, its name, and a chevron opening its menu, which holds Settings as Figma's
 * does. Signed out, the same row offers to sign in.
 */
const {
  account = null,
  cloud = true,
  checking = false
} = defineProps<{
  account?: HomeCloudAccount | null
  /** The build has Cloud, so there is an account to sign in to. */
  cloud?: boolean
  /** Cloud has yet to say whether this app is signed in. */
  checking?: boolean
}>()

const emit = defineEmits<{
  connect: []
  openAccount: []
  switchServer: []
  newWorkspace: []
  signOut: []
}>()

const ui = fileBrowser()
const menuUI = menu()
/** The account's first letter, as Aura's switcher marks it. */
const initial = computed(() => Array.from(account?.name.trim() ?? '')[0]?.toLocaleUpperCase() ?? '')
const t = useMessages('cloud/editor')
const settings = useMessages('settings')
</script>

<template>
  <div :class="ui.account()">
    <AppDropdownMenuRoot v-if="account" :modal="false">
      <DropdownMenuTrigger
        :class="ui.accountTrigger()"
        :aria-label="t.homeAccount({ email: account.email })"
      >
        <span :class="ui.accountIcon()" aria-hidden="true">{{ initial }}</span>
        <span :class="ui.accountName()">{{ account.name }}</span>
        <icon-lucide-chevron-down :class="ui.accountChevron()" />
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent
          side="bottom"
          align="start"
          :side-offset="4"
          :class="[menuUI.content(), 'w-56']"
        >
          <DropdownMenuLabel :class="[menuUI.label(), 'flex items-center gap-2 pb-1.5']">
            <AccountAvatar :id="account.id" :name="account.name" :image="account.image" />
            <span class="min-w-0">
              <span class="block truncate text-xs text-surface">{{ account.name }}</span>
              <span class="block truncate">{{ account.email }}</span>
              <span class="block truncate">{{ account.host }}</span>
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator :class="menuUI.separator()" />
          <DropdownMenuItem
            :class="menuUI.item({ justify: 'start' })"
            @select="openSettingsDialog()"
          >
            <icon-lucide-settings :class="menuUI.icon()" />
            {{ settings.title }}
          </DropdownMenuItem>
          <DropdownMenuItem
            :class="menuUI.item({ justify: 'start' })"
            @select="emit('openAccount')"
          >
            <icon-lucide-external-link :class="menuUI.icon()" />
            {{ t.homeAccountSettings }}
          </DropdownMenuItem>
          <DropdownMenuItem
            :class="menuUI.item({ justify: 'start' })"
            @select="emit('newWorkspace')"
          >
            <icon-lucide-plus :class="menuUI.icon()" />
            {{ t.homeNewWorkspace }}
          </DropdownMenuItem>
          <DropdownMenuItem
            :class="menuUI.item({ justify: 'start' })"
            @select="emit('switchServer')"
          >
            <icon-lucide-server :class="menuUI.icon()" />
            {{ t.homeConnectAnotherServer }}
          </DropdownMenuItem>
          <DropdownMenuSeparator :class="menuUI.separator()" />
          <DropdownMenuItem :class="menuUI.item({ justify: 'start' })" @select="emit('signOut')">
            <icon-lucide-log-out :class="menuUI.icon()" />
            {{ t.signOut }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>
    <div
      v-else-if="checking"
      :class="ui.accountTrigger()"
      role="status"
      :aria-label="t.checkingServer"
    >
      <AppSkeleton class="size-4 shrink-0 rounded-full" />
      <AppSkeleton class="w-24" />
    </div>
    <AppDropdownMenuRoot v-else :modal="false">
      <DropdownMenuTrigger :class="ui.accountTrigger()" data-test-id="home-sign-in">
        <span :class="ui.accountIcon()"><icon-lucide-user class="size-3" /></span>
        <span :class="ui.accountName()">{{ cloud ? t.homeSignIn : settings.title }}</span>
        <icon-lucide-chevron-down :class="ui.accountChevron()" />
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent
          side="bottom"
          align="start"
          :side-offset="4"
          :class="[menuUI.content(), 'w-56']"
        >
          <DropdownMenuItem
            v-if="cloud"
            :class="menuUI.item({ justify: 'start' })"
            data-test-id="home-sign-in-menu"
            @select="emit('connect')"
          >
            <icon-lucide-log-in :class="menuUI.icon()" />
            {{ t.homeSignIn }}
          </DropdownMenuItem>
          <DropdownMenuItem
            :class="menuUI.item({ justify: 'start' })"
            @select="openSettingsDialog()"
          >
            <icon-lucide-settings :class="menuUI.icon()" />
            {{ settings.title }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>
  </div>
</template>
