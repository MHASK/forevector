<script setup lang="ts">
import type { DocumentInvitationEmailPayload } from '../schema'
import BrandEmail from './BrandEmail.vue'
import EmailText from './EmailText.vue'
import { useEmailLocalization } from './localization'

const { payload } = defineProps<{ payload: DocumentInvitationEmailPayload }>()

const { t, dateTime } = useEmailLocalization()
const names = { inviter: payload.inviterName ?? t.someone, document: payload.documentName }
// Forevector: an invitation to comment says so.
const messages = {
  edit: t.documentInvitationEdit,
  comment: t.documentInvitationComment,
  view: t.documentInvitationView
}
const message = messages[payload.permission](names)
</script>

<template>
  <BrandEmail
    :preview="message"
    :heading="t.documentInvitationHeading"
    :action="{ label: t.documentInvitationAction, url: payload.acceptanceURL }"
  >
    <EmailText>{{ message }}</EmailText>
    <template #note>{{ t.invitationExpires({ date: dateTime(payload.expiresAt) }) }}</template>
  </BrandEmail>
</template>
