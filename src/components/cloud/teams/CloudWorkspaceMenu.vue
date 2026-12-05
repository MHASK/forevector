<!--
  What Cloud adds to the workspace switcher's menu at the top of Home's sidebar: the
  workspaces whose invitations wait for the account, to join, then, for the workspace the sidebar
  shows (none for this device), its members, its groups, and, for its administrators, its settings,
  where its Storage is too.
-->
<script setup lang="ts">
import { DropdownMenuItem, DropdownMenuSeparator } from 'reka-ui'
import { computed, onMounted } from 'vue'

import { useMessages } from '@onnich/vue/i18n'
import { vTestId } from '@onnich/vue/testing'

import { homeCloudServer } from '@/app/cloud/servers/store'
import { openWorkspaceAdmin } from '@/app/cloud/teams/admin'
import { workspaceBrowser } from '@/app/cloud/teams/browser'
import { openGroups } from '@/app/cloud/teams/members'
import { openWorkspaceMembers } from '@/app/cloud/workspaces/manage'
import {
  loadPendingWorkspaceInvitations,
  pendingWorkspaceInvitations
} from '@/app/forevector/workspace-setup/join'
import { openWorkspaceSetup } from '@/app/forevector/workspace-setup/state'
import { menu } from '@/components/ui/menu/menu'

const { workspaceId = null } = defineProps<{ workspaceId?: string | null }>()

const menuUI = menu()
const action = menuUI.item({ justify: 'start' })
const t = useMessages('cloud/teams')
const editor = useMessages('cloud/editor')
const setup = useMessages('cloud/setup')

const serverId = computed(() => homeCloudServer.value?.id ?? null)
const invitations = computed(() => pendingWorkspaceInvitations(serverId.value))
const place = computed(() =>
  serverId.value && workspaceId ? { serverId: serverId.value, workspaceId } : null
)
const browser = computed(() =>
  place.value ? workspaceBrowser(place.value.serverId, place.value.workspaceId) : null
)

onMounted(() => {
  if (serverId.value) void loadPendingWorkspaceInvitations(serverId.value)
})
</script>

<template>
  <template v-if="serverId">
    <DropdownMenuItem
      v-for="invitation in invitations"
      :key="invitation.id"
      :class="action"
      v-test-id="`home-join-workspace-${invitation.workspaceId}`"
      @select="openWorkspaceSetup({ kind: 'join', serverId, invitation })"
    >
      <icon-lucide-log-in :class="menuUI.icon()" data-direction="reading" />
      <span class="truncate">{{ setup.joinTitle({ workspace: invitation.workspaceName }) }}</span>
    </DropdownMenuItem>
  </template>
  <template v-if="place">
    <DropdownMenuSeparator :class="menuUI.separator()" />
    <DropdownMenuItem
      :class="action"
      data-test-id="home-workspace-members"
      @select="openWorkspaceMembers(place.serverId, place.workspaceId)"
    >
      <icon-lucide-user-plus :class="menuUI.icon()" />
      {{ editor.homeMembers }}
    </DropdownMenuItem>
    <DropdownMenuItem v-if="browser" :class="action" @select="openGroups(place)">
      <icon-lucide-users-round :class="menuUI.icon()" />
      {{ t.groups }}
    </DropdownMenuItem>
    <DropdownMenuItem
      v-if="browser?.canManageWorkspace"
      :class="action"
      data-test-id="home-workspace-settings"
      @select="openWorkspaceAdmin(place)"
    >
      <icon-lucide-shield :class="menuUI.icon()" />
      {{ t.workspaceSettings }}
    </DropdownMenuItem>
  </template>
</template>
