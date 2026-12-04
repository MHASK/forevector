<script setup lang="ts">
import { useMessages } from '@open-pencil/vue/i18n'

import EmptyState from '@/components/forevector/character/EmptyState.vue'
import AppButton from '@/components/ui/button/AppButton.vue'

/** Forevector: a team with only you in it, and Invite where you may invite. */
const { canInvite = false } = defineProps<{ team: string; canInvite?: boolean }>()
const emit = defineEmits<{ invite: [] }>()
const files = useMessages('files')
</script>

<template>
  <EmptyState
    :heading="files.inviteTeamTitle"
    :detail="files.inviteTeamDetail"
    data-test-id="home-team-alone"
  >
    <template v-if="canInvite" #default>
      <AppButton
        color="primary"
        variant="solid"
        size="md"
        data-test-id="home-team-alone-invite"
        @click="emit('invite')"
      >
        {{ files.invite }}
      </AppButton>
    </template>
  </EmptyState>
</template>
