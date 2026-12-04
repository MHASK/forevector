<script setup lang="ts">
import { nextTick, onMounted, ref, useTemplateRef, watch } from 'vue'

import { DEFAULT_NUDGE_PREFERENCES, type NudgePreferences } from '@open-pencil/core'
import { useMessages } from '@open-pencil/vue/i18n'

import { NUDGE_ANCHOR } from '@/app/forevector/settings/anchors'
import { applyNudgePreferences } from '@/app/forevector/settings/nudge'
import { settingsDialogAnchor } from '@/app/settings/dialog'
import { appPreferences } from '@/app/settings/preferences/store'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import { presetNumberSizes } from '@/theme/input/preset-number'

/**
 * Forevector: Figma's Nudge amount, kept under Settings › Advanced: how far an arrow key moves the
 * selection, and how far with Shift.
 */
const settings = useMessages('settings')

type Amount = keyof NudgePreferences
const amounts: Amount[] = ['small', 'big']
const labels = { small: () => settings.value.smallNudge, big: () => settings.value.bigNudge }

const current = () => appPreferences.value.editing.nudge
const drafts = ref<Record<Amount, string>>({
  small: String(current().small),
  big: String(current().big)
})
watch(
  () => ({ ...current() }),
  (nudge) => {
    drafts.value = { small: String(nudge.small), big: String(nudge.big) }
  }
)

/** Takes a typed amount above 0; anything else puts the stored one back. */
function commit(amount: Amount) {
  const value = Number(drafts.value[amount])
  if (!Number.isFinite(value) || value <= 0 || value > 10000) {
    drafts.value[amount] = String(current()[amount])
    return
  }
  if (value !== current()[amount]) applyNudgePreferences({ [amount]: value })
}

function reset(amount: Amount) {
  applyNudgePreferences({ [amount]: DEFAULT_NUDGE_PREFERENCES[amount] })
}

const fields = useTemplateRef<{ focus: () => void }[]>('fields')

onMounted(async () => {
  if (settingsDialogAnchor.value !== NUDGE_ANCHOR) return
  settingsDialogAnchor.value = null
  await nextTick()
  fields.value?.[0]?.focus()
})
</script>

<template>
  <SettingsSection>
    <template #title>{{ settings.nudgeAmount }}</template>
    <template #description>{{ settings.nudgeAmountDescription }}</template>
    <SettingsGroup>
      <SettingsRow
        v-for="amount in amounts"
        :key="amount"
        :label="labels[amount]()"
        :modified="current()[amount] !== DEFAULT_NUDGE_PREFERENCES[amount]"
        @reset="reset(amount)"
      >
        <AppInput
          ref="fields"
          v-model="drafts[amount]"
          type="number"
          size="xs"
          :min="0.01"
          :step="1"
          :aria-label="labels[amount]()"
          :class="presetNumberSizes.field"
          :data-test-id="`settings-nudge-${amount}`"
          @enter="commit(amount)"
          @blur="commit(amount)"
        />
      </SettingsRow>
    </SettingsGroup>
  </SettingsSection>
</template>
