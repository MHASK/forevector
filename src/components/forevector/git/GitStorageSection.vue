<script setup lang="ts">
import { ref, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  checkpointMinutes,
  DEFAULT_CHECKPOINT_MINUTES,
  parseCheckpointMinutes
} from '@/app/forevector/git/checkpoints'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import { IS_TAURI } from '@/constants'
import { presetNumberSizes } from '@/theme/input/preset-number'

const t = useMessages('work/git')
const draft = ref(String(checkpointMinutes.value))

watch(checkpointMinutes, (minutes) => {
  draft.value = String(minutes)
})

function commit() {
  const minutes = parseCheckpointMinutes(draft.value)
  if (minutes === null) {
    draft.value = String(checkpointMinutes.value)
    return
  }
  checkpointMinutes.value = minutes
}

function reset() {
  checkpointMinutes.value = DEFAULT_CHECKPOINT_MINUTES
}
</script>

<template>
  <!-- Forevector: files kept in a git folder, and how often they get a checkpoint commit. -->
  <SettingsSection v-if="IS_TAURI">
    <template #title>{{ t.settingsHeading }}</template>
    <template #description>{{ t.settingsDescription }}</template>
    <SettingsGroup>
      <SettingsRow
        :label="t.checkpointLabel"
        :description="t.checkpointHint"
        :modified="checkpointMinutes !== DEFAULT_CHECKPOINT_MINUTES"
        @reset="reset"
      >
        <div class="flex items-center gap-2">
          <AppInput
            v-model="draft"
            type="number"
            size="xs"
            :min="0"
            :max="480"
            :step="1"
            :aria-label="t.checkpointLabel"
            :class="presetNumberSizes.field"
            data-test-id="settings-git-checkpoint-minutes"
            @enter="commit"
            @blur="commit"
          />
          <span class="text-xs text-muted">{{ t.minutes }}</span>
        </div>
      </SettingsRow>
    </SettingsGroup>
  </SettingsSection>
</template>
