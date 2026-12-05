<!--
  A workspace's teams in Home's sidebar, under Starred: the teams the person sees, each
  folding over its projects, with a + to make a team. Its places and its switcher are
  `CloudWorkspacePlaces` and `CloudWorkspaceMenu`.
-->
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

import type { ProjectSummary, TeamSummary } from '@onnich/cloud/contract'
import { useMessages } from '@onnich/vue/i18n'

import { loadWorkspaceBrowser } from '@/app/cloud/teams/browser'
import { openRoles } from '@/app/cloud/teams/members'
import { joinTeam, openDeleteDialog, openNameDialog } from '@/app/cloud/teams/structure'
import { openWorkspaceSetup } from '@/app/forevector/workspace-setup/state'
import { fileBrowser } from '@/components/forevector/home/ui'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menu } from '@/components/ui/menu/menu'
import Tip from '@/components/ui/overlay/Tip.vue'

import { cloudTeams } from './ui'
import { useCloudWorkspace } from './useCloudWorkspace'

const { workspaceId } = defineProps<{ workspaceId: string }>()

const ui = fileBrowser()
const teams = cloudTeams()
const menuUI = menu()
const t = useMessages('cloud/teams')
const { serverId, place, browser, isActive, select } = useCloudWorkspace(() => workspaceId)
const collapsed = useLocalStorage<string[]>('forevector:home-collapsed-teams', [])

watch(
  [serverId, () => workspaceId],
  ([id, workspace]) => {
    if (id) void loadWorkspaceBrowser(id, workspace)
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
const visibilityLabel = computed(() => ({
  open: t.value.visibilityOpen,
  closed: t.value.visibilityClosed,
  secret: t.value.visibilitySecret
}))
const canAskToJoin = (team: TeamSummary) =>
  !team.role && !team.canJoin && !team.joinRequested && team.visibility === 'closed'
</script>

<template>
  <div v-if="place && browser" :class="teams.tree()" data-test-id="cloud-workspace-tree">
    <div :class="ui.header()">
      <span :class="ui.title()">{{ t.teams }}</span>
      <!-- A group's action as Aura's, 24 wide and 4 from the row's end. -->
      <div v-if="browser.canCreateTeams" :class="ui.actions()">
        <IconButton
          :label="t.newTeam"
          size="xs"
          data-test-id="home-new-team"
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
            expanded(team) ? t.collapseTeam({ name: team.name }) : t.expandTeam({ name: team.name })
          "
          @click="toggle(team)"
        >
          <icon-lucide-chevron-down v-if="expanded(team)" class="size-3" />
          <icon-lucide-chevron-right v-else class="size-3" data-direction="reading" />
        </button>
        <button
          type="button"
          :class="ui.rowItem()"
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
  </div>
</template>
