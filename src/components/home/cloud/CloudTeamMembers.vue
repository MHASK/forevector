<script setup lang="ts">
import { useAsyncState } from '@vueuse/core'
import { computed, watch } from 'vue'

import type { TeamMembers, TeamSummary } from '@open-pencil/cloud/contract'
import { useMessages } from '@open-pencil/vue/i18n'

import { teamsRevision } from '@/app/cloud/teams/browser'
import { teamClient } from '@/app/cloud/teams/client'
import FileBrowserNoTeam from '@/components/forevector/home/FileBrowserNoTeam.vue'
import { fileBrowser } from '@/components/forevector/home/ui'
import AccountAvatar from '@/components/presence/AccountAvatar.vue'

/**
 * Forevector: a team's members on its page, as Figma's Members tab lists them: each person and
 * group with their role in the team. Roles change in the members dialog Invite opens.
 */
const { serverId, team } = defineProps<{ serverId: string; team: TeamSummary }>()
const emit = defineEmits<{ invite: [] }>()

const t = useMessages('cloud/editor')
const teams = useMessages('cloud/teams')
const files = useMessages('files')
const ui = fileBrowser()

const NONE: TeamMembers = { members: [], groups: [], requests: [] }
const {
  state: holders,
  isLoading,
  error,
  execute
} = useAsyncState(async () => {
  const client = teamClient(serverId)
  return client ? client.listTeamMembers(team.id) : NONE
}, NONE)
// Another team, or a change to who is in this one, lists them again.
watch([() => serverId, () => team.id, teamsRevision], () => void execute())

const roles = computed(() => ({
  viewer: t.value.roleViewer,
  editor: t.value.roleEditor,
  admin: t.value.roleAdmin
}))
const empty = computed(
  () => !isLoading.value && !holders.value.members.length && !holders.value.groups.length
)
// Forevector: a team of one, which the drawing of a seat waiting for the next person answers.
const alone = computed(
  () => !isLoading.value && holders.value.members.length === 1 && !holders.value.groups.length
)
</script>

<template>
  <p v-if="error" :class="ui.empty()" role="alert">{{ teams.failureUnavailable }}</p>
  <div v-else :class="ui.list()" data-test-id="home-team-members">
    <div :class="ui.columns()">
      <span :class="ui.columnName()">{{ files.columnName }}</span>
      <span :class="ui.columnModified()">{{ teams.roleLabel }}</span>
      <span :class="ui.columnMenu()" />
    </div>
    <div v-if="isLoading" role="status" :aria-label="teams.loading">
      <div v-for="index in 3" :key="index" :class="ui.member()">
        <span :class="ui.memberMark()" />
        <span class="h-2 w-40 animate-pulse rounded-full bg-panel-field" />
      </div>
    </div>
    <template v-else>
      <div v-for="member in holders.members" :key="member.userId" :class="ui.member()">
        <AccountAvatar :id="member.userId" :name="member.name" :image="member.image" />
        <span :class="ui.memberBody()">
          <span :class="ui.memberName()">{{ member.name }}</span>
          <span :class="ui.memberDetail()">{{ member.email }}</span>
        </span>
        <span :class="ui.memberRole()">{{ roles[member.role] }}</span>
        <span :class="ui.columnMenu()" aria-hidden="true" />
      </div>
      <div v-for="group in holders.groups" :key="group.groupId" :class="ui.member()">
        <span :class="ui.memberMark()"><icon-lucide-users class="size-3.5" /></span>
        <span :class="ui.memberBody()">
          <span :class="ui.memberName()">{{ group.name }}</span>
          <span :class="ui.memberDetail()">{{ t.shareMemberCount(group.memberCount) }}</span>
        </span>
        <span :class="ui.memberRole()">{{ roles[group.role] }}</span>
        <span :class="ui.columnMenu()" aria-hidden="true" />
      </div>
    </template>
    <p v-if="empty" class="px-4 py-6 text-muted">{{ teams.noPeople }}</p>
  </div>
  <FileBrowserNoTeam
    v-if="!error && alone"
    :team="team.name"
    :can-invite="team.canManage"
    @invite="emit('invite')"
  />
</template>
