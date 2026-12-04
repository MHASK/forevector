<script setup lang="ts">
import { ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useCollabIdentity } from '@/app/collab/identity'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import AppInput from '@/components/ui/input/AppInput.vue'

/**
 * The one name others see in every shared room; while empty, rooms use a generated one.
 * Forevector: a row of General's opening rows, its field at the end, as Aura's Display name.
 */
const messages = useMessages('collaboration')
const identity = useCollabIdentity()
const draft = ref(identity.hasChosenName.value ? identity.name.value : '')

function save() {
  identity.setName(draft.value)
}
</script>

<template>
  <SettingsRow
    as="label"
    :label="messages.nameSettingTitle"
    :description="messages.nameSettingDescription"
  >
    <AppInput
      v-model="draft"
      data-test-id="settings-collab-name"
      class="w-full sm:w-56"
      :aria-label="messages.nameSettingTitle"
      :placeholder="messages.enterYourName"
      @change="save"
      @enter="save"
    />
  </SettingsRow>
</template>
