<script setup lang="ts">
import { useMessages } from '@open-pencil/vue/i18n'

import type { ActivityTarget } from '@/app/forevector/activity/entries'
import { useFilesActivity, type ActivityFile } from '@/app/forevector/activity/files'

import ActivityList from './ActivityList.vue'
import { useActivityPeople } from './useActivityPeople'

const { files, serverId } = defineProps<{
  files: readonly ActivityFile[]
  serverId: string
}>()
const emit = defineEmits<{ open: [fileId: string, target: ActivityTarget | null] }>()

const t = useMessages('work/activity')
const activity = useFilesActivity(() => files)
const people = useActivityPeople(() => serverId)
</script>

<template>
  <!-- Forevector: a project's activity on its page on Home, in place of its files: its files'
       entries (`app/forevector/activity`), named by the members of the server the project is on
       (`serverId`), listed by `ActivityList`. Picking a row opens the file where it happened. -->
  <section :aria-label="t.activity" data-test-id="project-activity">
    <ActivityList
      :days="activity.days.value"
      :people="people"
      @open="emit('open', $event.file.id, $event.target)"
    />
  </section>
</template>
