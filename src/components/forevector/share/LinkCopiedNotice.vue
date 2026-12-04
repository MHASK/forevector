<script setup lang="ts">
import { tv } from 'tailwind-variants'

import { useNotificationMessages } from '@/app/i18n/notifications'
import sharePopoverTheme from '@/theme/forevector/share-popover'

import { useLinkCopiedNotice } from './copied'

const notifications = useNotificationMessages()
const notice = useLinkCopiedNotice()
const { visible, message } = notice
const draws = notice.host()
const ui = tv(sharePopoverTheme)()
</script>

<template>
  <!-- Forevector: the measured copied notice, at the bottom centre while Share's copy is fresh. -->
  <Teleport v-if="draws" to="body">
    <div role="status" aria-live="polite" class="contents">
      <div v-if="visible" data-test-id="share-link-copied" :class="ui.notice()">
        {{ message ?? notifications.linkCopied }}
      </div>
    </div>
  </Teleport>
</template>
