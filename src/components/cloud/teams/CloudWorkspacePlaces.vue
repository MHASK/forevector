<!--
  A workspace's places in Home's sidebar, as Figma's file browser lists a team's under
  its switcher: its drafts, with a + for a new one, all its projects, its Resources, and Trash. It
  asks the server for the invitations waiting for the account, so the switcher's menu opens on them.
-->
<script setup lang="ts">
import { computed, watch } from 'vue'

import { useMessages } from '@onnich/vue/i18n'

import { cloudConnection } from '@/app/cloud/sessions/connection'
import { CLOUD_STORAGE_PROVIDER_ID } from '@/app/cloud/sessions/token'
import { createInHomeScope } from '@/app/cloud/teams/structure'
import { loadPendingWorkspaceInvitations } from '@/app/forevector/workspace-setup/join'
import { homeLocation } from '@/app/home/location'
import { fileBrowser } from '@/components/forevector/home/ui'
import IconButton from '@/components/ui/button/IconButton.vue'

import { useCloudWorkspace } from './useCloudWorkspace'

const { workspaceId } = defineProps<{ workspaceId: string }>()

const ui = fileBrowser()
const t = useMessages('cloud/teams')
const editor = useMessages('cloud/editor')
const files = useMessages('files')
const { serverId, isActive, select } = useCloudWorkspace(() => workspaceId)

const workspace = computed(() =>
  serverId.value
    ? cloudConnection(serverId.value).workspaces.find((entry) => entry.id === workspaceId)
    : undefined
)
const resourcesOpen = computed(() => homeLocation.value.kind === 'resources')
const trashOpen = computed(() => homeLocation.value.kind === 'trash')
function openResources() {
  homeLocation.value = { kind: 'resources' }
}
function openTrash() {
  homeLocation.value = { kind: 'trash' }
}

function newDraft() {
  if (!serverId.value) return
  select({ kind: 'drafts' })
  void createInHomeScope({
    providerId: CLOUD_STORAGE_PROVIDER_ID,
    profileId: serverId.value,
    containerId: workspaceId
  })
}

watch(
  serverId,
  (id) => {
    if (id) void loadPendingWorkspaceInvitations(id)
  },
  { immediate: true }
)
</script>

<template>
  <div :class="ui.itemRow()">
    <button
      type="button"
      :class="ui.item()"
      :data-active="isActive({ kind: 'drafts' })"
      data-test-id="home-workspace-drafts"
      @click="select({ kind: 'drafts' })"
    >
      <icon-lucide-file :class="ui.icon()" />
      <span :class="ui.label()">{{ t.drafts }}</span>
    </button>
    <IconButton
      v-if="workspace && workspace.role !== 'viewer'"
      :label="editor.homeNewDesign"
      size="xs"
      :class="ui.itemAction()"
      @click="newDraft"
    >
      <icon-lucide-plus class="size-3.5" />
    </IconButton>
  </div>
  <button
    type="button"
    :class="ui.item()"
    :data-active="isActive({ kind: 'all' })"
    data-test-id="home-all-projects"
    @click="select({ kind: 'all' })"
  >
    <icon-lucide-layout-grid :class="ui.icon()" />
    <span :class="ui.label()">{{ t.allProjects }}</span>
  </button>
  <button
    type="button"
    :class="ui.item()"
    :data-active="resourcesOpen"
    data-test-id="home-resources"
    @click="openResources"
  >
    <icon-lucide-library :class="ui.icon()" />
    <span :class="ui.label()">{{ files.resources }}</span>
  </button>
  <button
    type="button"
    :class="ui.item()"
    :data-active="trashOpen"
    data-test-id="home-trash-place"
    @click="openTrash"
  >
    <icon-lucide-trash-2 :class="ui.icon()" />
    <span :class="ui.label()">{{ editor.homeTrash }}</span>
  </button>
</template>
