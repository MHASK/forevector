<script setup lang="ts">
import { useLocalStorage } from '@vueuse/core'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from 'reka-ui'
import { computed, watch } from 'vue'

import type { ProjectSummary, TeamSummary } from '@open-pencil/cloud/contract'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { homeCloudServer } from '@/app/cloud/servers/store'
import { cloudConnection } from '@/app/cloud/sessions/connection'
import { CLOUD_STORAGE_PROVIDER_ID } from '@/app/cloud/sessions/token'
import { openWorkspaceAdmin } from '@/app/cloud/teams/admin'
import {
  homeScope,
  loadWorkspaceBrowser,
  selectHomeScope,
  workspaceBrowser,
  type HomeScope
} from '@/app/cloud/teams/browser'
import { openGroups, openRoles } from '@/app/cloud/teams/members'
import {
  createInHomeScope,
  joinTeam,
  openDeleteDialog,
  openNameDialog
} from '@/app/cloud/teams/structure'
import { openNewWorkspace, openWorkspaceMembers } from '@/app/cloud/workspaces/manage'
import {
  loadPendingWorkspaceInvitations,
  pendingWorkspaceInvitations
} from '@/app/forevector/workspace-setup/join'
import { openWorkspaceSetup } from '@/app/forevector/workspace-setup/state'
import { homeLocation } from '@/app/home/location'
// Forevector: drawn as the file browser's sidebar.
import { fileBrowser } from '@/components/forevector/home/ui'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menu } from '@/components/ui/menu/menu'
import Tip from '@/components/ui/overlay/Tip.vue'

import { cloudTeams } from './ui'

/**
 * Forevector: a workspace's places in Home's sidebar, as Figma's file browser lists a team's: the
 * workspace's row, whose menu switches to another and manages this one, its drafts, all its
 * projects, and Trash; then each team the person sees with its projects.
 */
const { workspaceId, attention = false } = defineProps<{
  workspaceId: string
  /** A file in the workspace changed in two places and waits for a review. */
  attention?: boolean
}>()

const ui = fileBrowser()
const teams = cloudTeams()
const menuUI = menu()
const t = useMessages('cloud/teams')
const editor = useMessages('cloud/editor')
const files = useMessages('files')

const serverId = computed(() => homeCloudServer.value?.id ?? null)
const place = computed(() => (serverId.value ? { serverId: serverId.value, workspaceId } : null))
const browser = computed(() =>
  serverId.value ? workspaceBrowser(serverId.value, workspaceId) : null
)
const scope = computed(() => homeScope(workspaceId, browser.value))
const open = computed(
  () => homeLocation.value.kind === 'workspace' && homeLocation.value.id === workspaceId
)
const connection = computed(() => (serverId.value ? cloudConnection(serverId.value) : null))
/** The person's own workspaces; the community gallery has its own row. */
const ownWorkspaces = computed(() => {
  const gallery = connection.value?.discovery?.community?.workspaceId
  return (connection.value?.workspaces ?? []).filter((workspace) => workspace.id !== gallery)
})
const workspace = computed(() => ownWorkspaces.value.find((entry) => entry.id === workspaceId))
const invitations = computed(() => pendingWorkspaceInvitations(serverId.value))
const setup = useMessages('cloud/setup')
function menuOpened(isOpen: boolean) {
  if (isOpen && serverId.value) void loadPendingWorkspaceInvitations(serverId.value)
}
const initial = computed(
  () => Array.from(workspace.value?.name.trim() ?? '')[0]?.toLocaleUpperCase() ?? ''
)
const trashOpen = computed(() => homeLocation.value.kind === 'trash')
// Forevector: the team's libraries and templates, between All folders and Trash as Figma's.
const resourcesOpen = computed(() => homeLocation.value.kind === 'resources')
function openResources() {
  homeLocation.value = { kind: 'resources' }
}
function openWorkspace(id: string) {
  homeLocation.value = { kind: 'workspace', id }
}
function openTrash() {
  homeLocation.value = { kind: 'trash' }
}
/** A new design among the workspace's drafts, as Figma's + beside Drafts. */
function newDraft() {
  if (!serverId.value) return
  select({ kind: 'drafts' })
  void createInHomeScope({
    providerId: CLOUD_STORAGE_PROVIDER_ID,
    profileId: serverId.value,
    containerId: workspaceId
  })
}
const collapsed = useLocalStorage<string[]>('forevector:home-collapsed-teams', [])

// The tree stays mounted as Home switches workspace: list the teams of the one it shows now.
watch(
  [serverId, () => workspaceId],
  ([id, workspace]) => {
    if (id) void loadWorkspaceBrowser(id, workspace)
  },
  { immediate: true }
)
watch(
  serverId,
  (id) => {
    if (id) void loadPendingWorkspaceInvitations(id)
  },
  { immediate: true }
)

const projectsOf = (team: TeamSummary): ProjectSummary[] =>
  browser.value?.projects.filter((project) => project.teamId === team.id) ?? []
const expanded = (team: TeamSummary) => !collapsed.value.includes(team.id)
function toggle(team: TeamSummary) {
  collapsed.value = expanded(team)
    ? [...collapsed.value, team.id]
    : collapsed.value.filter((id) => id !== team.id)
}
const isActive = (candidate: HomeScope) =>
  open.value &&
  scope.value.kind === candidate.kind &&
  (!('id' in candidate) || ('id' in scope.value && scope.value.id === candidate.id))
const select = (next: HomeScope) => selectHomeScope(workspaceId, next)
const visibilityLabel = computed(() => ({
  open: t.value.visibilityOpen,
  closed: t.value.visibilityClosed,
  secret: t.value.visibilitySecret
}))
const canAskToJoin = (team: TeamSummary) =>
  !team.role && !team.canJoin && !team.joinRequested && team.visibility === 'closed'
</script>

<template>
  <div v-if="place" :class="teams.tree()" data-test-id="cloud-workspace-tree">
    <AppDropdownMenuRoot :modal="false" @update:open="menuOpened">
      <DropdownMenuTrigger :class="ui.team()" data-test-id="home-team">
        <span :class="ui.teamMark()" aria-hidden="true">{{ initial }}</span>
        <span :class="ui.teamName()">{{ workspace?.name }}</span>
        <Tip v-if="attention" :label="editor.homeAttentionTip">
          <icon-lucide-git-compare-arrows
            :class="ui.attention()"
            role="img"
            :aria-label="editor.homeNeedsAttention"
          />
        </Tip>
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
            v-for="entry in ownWorkspaces"
            :key="entry.id"
            :class="menuUI.item({ justify: 'start' })"
            @select="openWorkspace(entry.id)"
          >
            <icon-lucide-check v-if="entry.id === workspaceId" :class="menuUI.icon()" />
            <span v-else :class="menuUI.icon()" />
            <span class="truncate">{{ entry.name }}</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            v-for="invitation in invitations"
            :key="invitation.id"
            :class="menuUI.item({ justify: 'start' })"
            v-test-id="`home-join-workspace-${invitation.workspaceId}`"
            @select="openWorkspaceSetup({ kind: 'join', serverId: place.serverId, invitation })"
          >
            <icon-lucide-log-in :class="menuUI.icon()" data-direction="reading" />
            <span class="truncate">{{
              setup.joinTitle({ workspace: invitation.workspaceName })
            }}</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            :class="menuUI.item({ justify: 'start' })"
            data-test-id="home-new-workspace"
            @select="openNewWorkspace(place.serverId)"
          >
            <icon-lucide-plus :class="menuUI.icon()" />
            {{ editor.homeNewWorkspace }}
          </DropdownMenuItem>
          <DropdownMenuSeparator :class="menuUI.separator()" />
          <DropdownMenuItem
            v-if="browser?.canCreateTeams"
            :class="menuUI.item({ justify: 'start' })"
            data-test-id="home-new-team"
            @select="openWorkspaceSetup({ kind: 'team', ...place })"
          >
            <icon-lucide-users :class="menuUI.icon()" />
            {{ t.newTeam }}
          </DropdownMenuItem>
          <DropdownMenuItem
            :class="menuUI.item({ justify: 'start' })"
            @select="openWorkspaceMembers(place.serverId, workspaceId)"
          >
            <icon-lucide-user-plus :class="menuUI.icon()" />
            {{ editor.homeMembers }}
          </DropdownMenuItem>
          <DropdownMenuItem
            v-if="browser"
            :class="menuUI.item({ justify: 'start' })"
            @select="openGroups(place)"
          >
            <icon-lucide-users-round :class="menuUI.icon()" />
            {{ t.groups }}
          </DropdownMenuItem>
          <DropdownMenuItem
            v-if="browser?.canManageWorkspace"
            :class="menuUI.item({ justify: 'start' })"
            @select="openWorkspaceAdmin(place)"
          >
            <icon-lucide-shield :class="menuUI.icon()" />
            {{ t.workspaceSettings }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>

    <div :class="ui.itemRow()">
      <button
        type="button"
        :class="ui.item()"
        :data-active="isActive({ kind: 'drafts' })"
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
      @click="select({ kind: 'all' })"
    >
      <icon-lucide-layout-grid :class="ui.icon()" />
      <span :class="ui.label()">{{ files.allFolders }}</span>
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

    <template v-if="browser">
      <div :class="ui.header()">
        <span :class="ui.title()">{{ t.teams }}</span>
        <!-- Forevector: a group's action as Aura's, 24 wide and 4 from the row's end. -->
        <div v-if="browser.canCreateTeams" :class="ui.actions()">
          <IconButton
            :label="t.newTeam"
            size="xs"
            @click="openWorkspaceSetup({ kind: 'team', ...place })"
          >
            <icon-lucide-plus class="size-3.5" />
          </IconButton>
        </div>
      </div>

      <p v-if="browser.teams.length === 0" :class="teams.empty()">{{ t.noTeams }}</p>

      <template v-for="team in browser.teams" :key="team.id">
        <div :class="teams.row()">
          <button
            type="button"
            :class="teams.disclosure()"
            :aria-expanded="expanded(team)"
            :aria-label="
              expanded(team)
                ? t.collapseTeam({ name: team.name })
                : t.expandTeam({ name: team.name })
            "
            @click="toggle(team)"
          >
            <icon-lucide-chevron-down v-if="expanded(team)" class="size-3" />
            <icon-lucide-chevron-right v-else class="size-3" data-direction="reading" />
          </button>
          <button
            type="button"
            :class="ui.item()"
            :data-active="isActive({ kind: 'team', id: team.id })"
            @click="select({ kind: 'team', id: team.id })"
          >
            <span :class="ui.label()">{{ team.name }}</span>
            <Tip v-if="team.visibility !== 'open'" :label="visibilityLabel[team.visibility]">
              <icon-lucide-lock
                v-if="team.visibility === 'closed'"
                :class="teams.visibility()"
                role="img"
                :aria-label="visibilityLabel.closed"
              />
              <icon-lucide-eye-off
                v-else
                :class="teams.visibility()"
                role="img"
                :aria-label="visibilityLabel.secret"
              />
            </Tip>
          </button>
          <div :class="teams.rowActions()">
            <button
              v-if="team.canJoin && !team.role"
              type="button"
              :class="teams.join()"
              @click="joinTeam(place, team)"
            >
              {{ t.joinTeam }}
            </button>
            <button
              v-else-if="canAskToJoin(team)"
              type="button"
              :class="teams.join()"
              @click="joinTeam(place, team)"
            >
              {{ t.askToJoin }}
            </button>
            <AppDropdownMenuRoot :modal="false">
              <DropdownMenuTrigger as-child>
                <IconButton :label="t.teamActions({ name: team.name })">
                  <icon-lucide-ellipsis class="size-3.5" />
                </IconButton>
              </DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent
                  side="bottom"
                  align="end"
                  :side-offset="4"
                  :class="[menuUI.content(), 'w-48']"
                >
                  <DropdownMenuItem
                    v-if="team.canCreateProjects"
                    :class="menuUI.item({ justify: 'start' })"
                    @select="openNameDialog(place, { kind: 'new-project', team })"
                  >
                    <icon-lucide-folder-plus :class="menuUI.icon()" />
                    {{ t.newProject }}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    :class="menuUI.item({ justify: 'start' })"
                    @select="openRoles(place, { kind: 'team', team })"
                  >
                    <icon-lucide-users :class="menuUI.icon()" />
                    {{ t.members }}
                  </DropdownMenuItem>
                  <template v-if="team.canManage">
                    <DropdownMenuItem
                      :class="menuUI.item({ justify: 'start' })"
                      @select="openNameDialog(place, { kind: 'team', team })"
                    >
                      <icon-lucide-settings-2 :class="menuUI.icon()" />
                      {{ t.teamSettings }}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator :class="menuUI.separator()" />
                    <DropdownMenuItem
                      :class="[menuUI.item({ justify: 'start' }), 'text-error']"
                      @select="openDeleteDialog(place, { kind: 'team', team })"
                    >
                      <icon-lucide-trash-2 :class="menuUI.icon()" />
                      {{ t.deleteTeam }}
                    </DropdownMenuItem>
                  </template>
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </AppDropdownMenuRoot>
          </div>
        </div>

        <div v-if="expanded(team)" :class="teams.nested()">
          <p v-if="projectsOf(team).length === 0" :class="teams.empty()">{{ t.noProjects }}</p>
          <div v-for="project in projectsOf(team)" :key="project.id" :class="teams.row()">
            <button
              type="button"
              :class="ui.item()"
              :data-active="isActive({ kind: 'project', id: project.id })"
              @click="select({ kind: 'project', id: project.id })"
            >
              <icon-lucide-folder :class="ui.icon()" />
              <span :class="ui.label()">{{ project.name }}</span>
            </button>
            <div :class="teams.rowActions()">
              <AppDropdownMenuRoot :modal="false">
                <DropdownMenuTrigger as-child>
                  <IconButton :label="t.projectActions({ name: project.name })">
                    <icon-lucide-ellipsis class="size-3.5" />
                  </IconButton>
                </DropdownMenuTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuContent
                    side="bottom"
                    align="end"
                    :side-offset="4"
                    :class="[menuUI.content(), 'w-48']"
                  >
                    <DropdownMenuItem
                      :class="menuUI.item({ justify: 'start' })"
                      @select="openRoles(place, { kind: 'project', project })"
                    >
                      <icon-lucide-users :class="menuUI.icon()" />
                      {{ t.members }}
                    </DropdownMenuItem>
                    <template v-if="project.canManage">
                      <DropdownMenuItem
                        :class="menuUI.item({ justify: 'start' })"
                        @select="openNameDialog(place, { kind: 'project', project })"
                      >
                        <icon-lucide-pencil :class="menuUI.icon()" />
                        {{ t.rename }}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator :class="menuUI.separator()" />
                      <DropdownMenuItem
                        :class="[menuUI.item({ justify: 'start' }), 'text-error']"
                        @select="openDeleteDialog(place, { kind: 'project', project })"
                      >
                        <icon-lucide-trash-2 :class="menuUI.icon()" />
                        {{ t.deleteProject }}
                      </DropdownMenuItem>
                    </template>
                  </DropdownMenuContent>
                </DropdownMenuPortal>
              </AppDropdownMenuRoot>
            </div>
          </div>
        </div>
      </template>
    </template>
  </div>
</template>
