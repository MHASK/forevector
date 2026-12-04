<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuTrigger
} from 'reka-ui'
import { computed, ref, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import HomeStatusLine from '@/components/forevector/character/HomeStatusLine.vue'
import type { HomeCloudAccount, HomeLocation } from '@/components/home/cloud/types'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppSkeleton from '@/components/ui/feedback/AppSkeleton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menu } from '@/components/ui/menu/menu'

import FileBrowserAccount from './FileBrowserAccount.vue'
import FileBrowserStarred from './FileBrowserStarred.vue'
import { fileBrowser } from './ui'

/**
 * Forevector: the file browser's sidebar, its places in Figma's order (research/figma-home.md at
 * the Forevector root) and drawn as Aura's app navigation (theme/forevector/file-browser.ts): the
 * account, Board and Home in Aura's order, and Community, then the team: a
 * Cloud workspace with its drafts, projects, Resources, teams, and Trash from the `workspace`
 * slot, or this device with its drafts and Resources while signed out. Then the storage bucket as
 * Aura's sidebar notice, Starred, and the status line at its foot.
 */
const {
  active,
  account = null,
  workspaces = [],
  storage = null,
  cloud = true,
  checking = false,
  drafts = false
} = defineProps<{
  active: HomeLocation
  /** The build has Cloud, so its sign-in and workspaces have a place. */
  cloud?: boolean
  /** Cloud has yet to say whether this app is signed in, so neither its places nor sign-in show. */
  checking?: boolean
  account?: HomeCloudAccount | null
  workspaces?: {
    id: string
    name: string
    attention?: boolean
    /** The server's community gallery, which anyone may open. */
    public?: boolean
  }[]
  /** The configured storage bucket, or a prompt to set it up. */
  storage?: { label: string; detail: string } | null
  /** This device keeps recent files, so its drafts can be listed. */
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
const menuUI = menu()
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
const STORAGE = { kind: 'storage', id: 'storage' } as const satisfies HomeLocation
const RESOURCES = { kind: 'resources', id: 'resources' } as const satisfies HomeLocation
// Files shared with the account show on Recents' tab, so Recents stays marked there.
const onRecents = computed(() => active.kind === 'recent' || active.kind === 'shared')

/**
 * Community, always there as Figma's: the server's gallery when it has one, or a page saying it
 * has none yet.
 */
const community = computed((): HomeLocation => {
  const gallery = workspaces.find((workspace) => workspace.public)
  return gallery ? { kind: 'workspace', id: gallery.id } : { kind: 'community', id: 'community' }
})
/** The team the sidebar shows: the workspace last opened, or the first of the person's own. */
const lastWorkspace = ref<string | null>(null)
watch(
  () => active,
  (location) => {
    const opened = workspaces.find((workspace) => workspace.id === location.id)
    if (location.kind === 'workspace' && !opened?.public) lastWorkspace.value = location.id
  },
  { immediate: true }
)
const team = computed(() => {
  const own = workspaces.filter((workspace) => !workspace.public)
  return own.find((workspace) => workspace.id === lastWorkspace.value) ?? own[0] ?? null
})
</script>

<template>
  <nav :class="ui.root()" :aria-label="t.homeLocations">
    <FileBrowserAccount
      :account="account"
      :cloud="cloud"
      :checking="checking"
      @connect="emit('connect')"
      @open-account="emit('openAccount')"
      @switch-server="emit('switchServer')"
      @new-workspace="emit('newWorkspace')"
      @sign-out="emit('signOut')"
    />
    <!-- Search is the list's own, in its toolbar (aura-shell components/ui/cloud-home.tsx:182-190). -->

    <div :class="ui.group()">
      <!-- Home as Aura's Home row (aura-shell components/nav/AppSidebar.tsx:78-92), then Reviews
           (user, 2026-12-04: "Reviews"), plain, with no count. -->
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

    <!-- Forevector: the projects and what is in them, as Aura's workspace list (WorkspaceRoster). -->
    <template v-if="$slots.projects">
      <div :class="ui.divider()" />
      <slot name="projects" />
    </template>

    <div :class="ui.divider()" />

    <div :class="ui.group()">
      <!-- The workspace's team row, drafts, projects, teams, and Trash, from Cloud. -->
      <slot
        v-if="cloud && account && team"
        name="workspace"
        :workspace-id="team.id"
        :attention="team.attention ?? false"
      />
      <div
        v-else-if="cloud && checking"
        :class="ui.item()"
        role="status"
        :aria-label="t.checkingServer"
      >
        <AppSkeleton class="size-4 shrink-0 rounded-full" />
        <AppSkeleton class="w-28" />
      </div>
      <template v-else>
        <AppDropdownMenuRoot v-if="cloud" :modal="false">
          <DropdownMenuTrigger :class="ui.team()" data-test-id="home-this-device">
            <span :class="ui.teamMark()"><icon-lucide-monitor class="size-3" /></span>
            <span :class="ui.teamName()">{{ files.thisDevice }}</span>
            <icon-lucide-chevron-down :class="ui.teamChevron()" />
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent
              side="bottom"
              align="start"
              :side-offset="4"
              :class="[menuUI.content(), 'w-56']"
            >
              <DropdownMenuItem
                :class="menuUI.item({ justify: 'start' })"
                @select="emit('connect')"
              >
                <icon-lucide-log-in :class="menuUI.icon()" />
                {{ t.homeSignIn }}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </AppDropdownMenuRoot>
        <div v-else :class="ui.team()">
          <span :class="ui.teamMark()"><icon-lucide-monitor class="size-3" /></span>
          <span :class="ui.teamName()">{{ files.thisDevice }}</span>
        </div>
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

    <button
      v-if="storage"
      type="button"
      :class="ui.card()"
      :data-active="isActive(STORAGE)"
      data-test-id="home-storage"
      @click="emit('select', STORAGE)"
    >
      <span :class="ui.cardBody()">
        <span :class="ui.cardTitle()">{{ storage.label }}</span>
        <span :class="ui.cardDetail()">{{ storage.detail }}</span>
      </span>
      <icon-lucide-chevron-right :class="ui.cardChevron()" data-direction="reading" />
    </button>

    <div :class="ui.divider()" />
    <FileBrowserStarred />
    <!-- The quiet status row at the foot, kept in view as the places scroll. -->
    <HomeStatusLine />
  </nav>
</template>
