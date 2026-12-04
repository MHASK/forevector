<script setup lang="ts">
/**
 * The line Dev Mode shows for a selected layer marked Ready for dev: who approved it and when,
 * and once someone edits it, that it changed since, with Review changes beside it.
 */
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { openHandoffCompare } from '@/app/forevector/handoff/compare'
import { useSelectedHandoff } from '@/app/forevector/handoff/selection'
import { useDateFormat } from '@/app/i18n/date'
import AppButton from '@/components/ui/button/AppButton.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'

const store = useEditorStore()
const messages = useMessages('statuses')
const dates = useDateFormat()
const handoff = useSelectedHandoff()

const approved = computed(() => {
  const record = handoff.value?.record
  if (!record) return ''
  return messages.value.approvedBy({
    name: record.by.name || messages.value.someone,
    time: dates.relative(record.at)
  })
})
</script>

<template>
  <PanelSection
    v-if="handoff"
    :label="handoff.changed ? messages.changedSinceReady : messages.readyForDev"
    data-test-id="handoff-approval"
  >
    <p class="text-2xs text-muted" data-test-id="handoff-approved-by">{{ approved }}</p>
    <AppButton
      v-if="handoff.changed"
      class="mt-2 w-full"
      data-test-id="handoff-review-changes"
      @click="openHandoffCompare(store, handoff.id)"
    >
      {{ messages.reviewChanges }}
    </AppButton>
  </PanelSection>
</template>
