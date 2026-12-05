<!--
  The file browser's sidebar, its places in Figma's order (research/figma-home.md at the
  Forevector root) drawn as Aura's app navigation (theme/forevector/file-browser.ts). At the top the
  workspace switcher, which holds the account too; then Home, Reviews and Community; then the places
  of the workspace it shows, Starred, that workspace's teams and their projects, and the status line
  at its foot. A workspace is one of the person's on the server Home shows, whose places, teams and
  switcher items come from Cloud through the `places`, `teams` and `menu` slots; or this device,
  with its drafts and Resources, the only one while signed out or in a build without Cloud.
-->
<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@onnich/vue/i18n'

import {
  homeWorkspaceLocation,
  THIS_DEVICE,
  useHomeWorkspace
} from '@/app/forevector/home/workspace'
import HomeStatusLine from '@/components/forevector/character/HomeStatusLine.vue'
import type { HomeCloudAccount, HomeLocation } from '@/components/home/cloud/types'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppSkeleton from '@/components/ui/feedback/AppSkeleton.vue'

import FileBrowserStarred from './FileBrowserStarred.vue'
import FileBrowserSwitcher from './FileBrowserSwitcher.vue'
import { fileBrowser } from './ui'

const {
  active,
  account = null,
  workspaces = [],
  cloud = true,
  checking = false,
  drafts = false
} = defineProps<{
  active: HomeLocation
  cloud?: boolean
  checking?: boolean
  account?: HomeCloudAccount | null
  workspaces?: readonly { id: string; name: string; attention?: boolean; public?: boolean }[]
  drafts?: boolean
}>()

const emit = defineEmits<{
  select: [location: HomeLocation]
  connect: []
  openAccount: []
  switchServer: []
  newWorkspace: []
  signOut: []
  newDraft: []
}>()

const ui = fileBrowser()
const t = useMessages('cloud/editor')
const teams = useMessages('cloud/teams')
const files = useMessages('files')
const work = useMessages('work/home')
const reviews = useMessages('reviews/home')
const isActive = (location: HomeLocation) =>
  active.kind === location.kind && active.id === location.id
const RECENT = { kind: 'recent', id: 'recent' } as const satisfies HomeLocation
const REVIEWS = { kind: 'reviews', id: 'reviews' } as const satisfies HomeLocation
const DRAFTS = { kind: 'drafts', id: 'drafts' } as const satisfies HomeLocation
const RESOURCES = { kind: 'resources', id: 'resources' } as const satisfies HomeLocation
const onRecents = computed(() => active.kind === 'recent' || active.kind === 'shared')

const community = computed((): HomeLocation => {
  const gallery = workspaces.find((workspace) => workspace.public)
  return gallery ? { kind: 'workspace', id: gallery.id } : { kind: 'community', id: 'community' }
})
const listed = computed(() => (cloud && account ? workspaces : []))
const { current } = useHomeWorkspace(() => ({ location: active, workspaces: listed.value }))
const workspaceId = computed(() => (current.value === THIS_DEVICE ? null : current.value))
</script>

<template>
  <nav :class="ui.root()" :aria-label="t.homeLocations">
    <FileBrowserSwitcher
      :current="current"
      :account="account"
      :workspaces="listed"
      :cloud="cloud"
      :checking="checking"
      @switch="emit('select', homeWorkspaceLocation($event))"
      @connect="emit('connect')"
      @open-account="emit('openAccount')"
      @switch-server="emit('switchServer')"
      @new-workspace="emit('newWorkspace')"
      @sign-out="emit('signOut')"
    >
      <template #menu><slot name="menu" :workspace-id="workspaceId" /></template>
    </FileBrowserSwitcher>
    <!-- Search is the list's own, in its toolbar (aura-shell components/ui/cloud-home.tsx:182-190). -->

    <div :class="ui.group()">
      <!-- Home as Aura's Home row (aura-shell components/nav/AppSidebar.tsx:78-92), then Reviews
           (user, 2026-12-04: "Reviews"), plain, with no count; then Community, always there as
           Figma's: the server's gallery when it has one, or a page saying it has none yet. Files
           shared with the account show on Home's tab, so Home stays marked there. -->
      <button
        type="button"
        :class="ui.primaryItem()"
        :data-active="onRecents"
        data-test-id="home-recents"
        @click="emit('select', RECENT)"
      >
        <icon-lucide-house :class="ui.icon()" />
        <span :class="ui.label()">{{ work.home }}</span>
      </button>
      <button
        type="button"
        :class="ui.primaryItem()"
        :data-active="isActive(REVIEWS)"
        data-test-id="home-reviews-place"
        @click="emit('select', REVIEWS)"
      >
        <icon-lucide-eye :class="ui.icon()" />
        <span :class="ui.label()">{{ reviews.reviews }}</span>
      </button>
      <button
        type="button"
        :class="ui.primaryItem()"
        :data-active="isActive(community)"
        data-test-id="home-community"
        @click="emit('select', community)"
      >
        <icon-lucide-box :class="ui.icon()" />
        <span :class="ui.label()">{{ files.community }}</span>
      </button>
    </div>

    <div :class="ui.divider()" />

    <!-- The places of the workspace the switcher shows: a Cloud workspace's drafts, all its
         projects, Resources and Trash, or this device's drafts and Resources. -->
    <div :class="ui.group()" data-test-id="home-places">
      <div v-if="cloud && checking" :class="ui.item()" role="status" :aria-label="t.checkingServer">
        <AppSkeleton class="size-4 shrink-0 rounded-full" />
        <AppSkeleton class="w-28" />
      </div>
      <slot v-else-if="workspaceId" name="places" :workspace-id="workspaceId" />
      <template v-else>
        <div v-if="drafts" :class="ui.itemRow()">
          <button
            type="button"
            :class="ui.item()"
            :data-active="isActive(DRAFTS)"
            data-test-id="home-drafts"
            @click="emit('select', DRAFTS)"
          >
            <icon-lucide-file :class="ui.icon()" />
            <span :class="ui.label()">{{ teams.drafts }}</span>
          </button>
          <IconButton
            :label="t.homeNewDesign"
            size="xs"
            :class="ui.itemAction()"
            @click="emit('newDraft')"
          >
            <icon-lucide-plus class="size-3.5" />
          </IconButton>
        </div>
        <button
          type="button"
          :class="ui.item()"
          :data-active="isActive(RESOURCES)"
          data-test-id="home-resources"
          @click="emit('select', RESOURCES)"
        >
          <icon-lucide-library :class="ui.icon()" />
          <span :class="ui.label()">{{ files.resources }}</span>
        </button>
      </template>
    </div>

    <div :class="ui.divider()" />
    <FileBrowserStarred />
    <div v-if="workspaceId && $slots.teams" :class="ui.teams()">
      <slot name="teams" :workspace-id="workspaceId" />
    </div>
    <!-- The quiet status row at the foot, kept in view as the places scroll. -->
    <HomeStatusLine />
  </nav>
</template>
