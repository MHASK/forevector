<!--
  Forevector: the full-window pages for workspaces: an opened invitation link to one, joining one
  from an invitation waiting for the account, and setting up a new workspace or team.
-->
<script setup lang="ts">
import { computed } from 'vue'

import { cloudInvitation, cloudInvitationOpen } from '@/app/cloud/invitations/flow'
import { workspaceSetup, workspaceSetupOpenings } from '@/app/forevector/workspace-setup/state'

import WorkspaceInvitationPage from './WorkspaceInvitationPage.vue'
import WorkspaceJoinPage from './WorkspaceJoinPage.vue'
import WorkspaceSetupFlow from './WorkspaceSetupFlow.vue'

const invitationShown = computed(
  () => cloudInvitationOpen.value && cloudInvitation.value?.kind === 'workspace'
)
</script>

<template>
  <WorkspaceInvitationPage v-if="invitationShown" />
  <template v-else-if="workspaceSetup">
    <WorkspaceJoinPage
      v-if="workspaceSetup.kind === 'join'"
      :key="workspaceSetupOpenings"
      :server-id="workspaceSetup.serverId"
      :invitation="workspaceSetup.invitation"
    />
    <WorkspaceSetupFlow v-else :key="workspaceSetupOpenings" :start="workspaceSetup" />
  </template>
</template>
