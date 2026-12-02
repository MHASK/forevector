<script setup lang="ts">
import { compact } from 'es-toolkit'
import { computed, onMounted, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  isIceURL,
  isSignalingURL,
  peerToPeerPreferences
} from '@/app/collab/transport/peer-to-peer'
import { useLiveSharingSource } from '@/app/collab/transport/source'
import { TURN_CREDENTIAL } from '@/app/collab/transport/turn-credential'
import { appCredentialServices } from '@/app/settings/credentials/app'
import type { CredentialStatus } from '@/app/settings/credentials/types'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppFormField from '@/components/ui/input/AppFormField.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppPasswordInput from '@/components/ui/input/AppPasswordInput.vue'
import AppTextarea from '@/components/ui/input/AppTextarea.vue'
import AppSwitch from '@/components/ui/toggle/AppSwitch.vue'

/**
 * Forevector: where live-sharing rooms meet and relay when no team server provides it: a
 * signaling broker, STUN and TURN servers, and the opt-in to public ones, which stays off unless
 * the person turns it on.
 */
const messages = useMessages('collaboration')
const common = useMessages('common')
const preferences = peerToPeerPreferences
const { source, refresh } = useLiveSharingSource()

// Examples, not text to translate: addresses look the same in every language.
const SIGNALING_EXAMPLE = 'wss://signal.example.com/mqtt'
const ICE_EXAMPLE = 'stun:turn.example.com:3478\nturn:turn.example.com:3478?transport=udp'

const signalingDraft = ref(preferences.value.signalingURL)
const iceDraft = ref(preferences.value.iceURLs.join('\n'))
const usernameDraft = ref(preferences.value.turnUsername)
const passwordDraft = ref('')
const passwordStatus = ref<CredentialStatus>('missing')

const signalingError = computed(() =>
  signalingDraft.value.trim() && !isSignalingURL(signalingDraft.value)
    ? messages.value.signalingServerInvalid
    : null
)
const iceLines = computed(() => compact(iceDraft.value.split('\n').map((line) => line.trim())))
const iceError = computed(() => {
  const invalid = iceLines.value.find((line) => !isIceURL(line))
  return invalid ? messages.value.iceServerInvalid({ address: invalid }) : null
})

const status = computed(() => {
  switch (source.value) {
    case 'team-server':
    case 'test':
      return messages.value.liveSharingUsesTeamServer
    case 'settings':
      return messages.value.liveSharingUsesSettings
    case 'public':
      return messages.value.liveSharingUsesPublic
    case null:
      return messages.value.liveSharingNotSetUp
    default:
      return ''
  }
})

function saveSignaling() {
  if (signalingError.value) return
  preferences.value = { ...preferences.value, signalingURL: signalingDraft.value.trim() }
}

function saveIce() {
  if (iceError.value) return
  preferences.value = { ...preferences.value, iceURLs: iceLines.value }
}

function saveUsername() {
  preferences.value = { ...preferences.value, turnUsername: usernameDraft.value.trim() }
}

async function readPasswordStatus() {
  passwordStatus.value = await appCredentialServices.manager
    .status(TURN_CREDENTIAL)
    .catch((): CredentialStatus => 'unavailable')
}

async function savePassword() {
  const value = passwordDraft.value
  if (!value) return
  await appCredentialServices.manager.set(TURN_CREDENTIAL, value)
  passwordDraft.value = ''
  await readPasswordStatus()
  await refresh()
}

async function clearPassword() {
  await appCredentialServices.manager.clear(TURN_CREDENTIAL)
  await readPasswordStatus()
  await refresh()
}

onMounted(() => {
  void refresh()
  void readPasswordStatus()
})
</script>

<template>
  <SettingsSection data-test-id="settings-live-sharing">
    <template #title>{{ messages.liveSharingServersTitle }}</template>
    <template #description>{{ messages.liveSharingServersDescription }}</template>
    <SettingsGroup>
      <p
        v-if="status"
        class="px-3 py-2.5 text-xs text-muted"
        role="status"
        data-test-id="settings-live-sharing-status"
      >
        {{ status }}
      </p>
      <div class="flex flex-col gap-3 px-3 py-2.5">
        <AppFormField v-slot="field" :label="messages.signalingServer" :error="signalingError">
          <AppInput
            :id="field.id"
            v-model="signalingDraft"
            class="w-full"
            :placeholder="SIGNALING_EXAMPLE"
            :state="field.invalid ? 'invalid' : 'idle'"
            :aria-invalid="field.invalid"
            :aria-describedby="field.describedBy"
            data-test-id="settings-live-sharing-signaling"
            @change="saveSignaling"
            @enter="saveSignaling"
          />
        </AppFormField>
        <AppFormField v-slot="field" :label="messages.iceServers" :error="iceError">
          <AppTextarea
            :id="field.id"
            v-model="iceDraft"
            :rows="3"
            :placeholder="ICE_EXAMPLE"
            :aria-invalid="field.invalid"
            :aria-describedby="field.describedBy"
            data-test-id="settings-live-sharing-ice"
            @change="saveIce"
          />
        </AppFormField>
        <div class="grid gap-3 sm:grid-cols-2">
          <AppFormField v-slot="field" :label="messages.turnUsername">
            <AppInput
              :id="field.id"
              v-model="usernameDraft"
              class="w-full"
              autocomplete="off"
              data-test-id="settings-live-sharing-turn-username"
              @change="saveUsername"
              @enter="saveUsername"
            />
          </AppFormField>
          <AppFormField
            v-slot="field"
            :label="messages.turnPassword"
            :hint="passwordStatus === 'configured' ? messages.turnPasswordSaved : undefined"
          >
            <AppPasswordInput
              :id="field.id"
              v-model="passwordDraft"
              class="w-full"
              autocomplete="new-password"
              :aria-describedby="field.describedBy"
              data-test-id="settings-live-sharing-turn-password"
              @change="savePassword"
              @enter="savePassword"
            />
          </AppFormField>
        </div>
        <div v-if="passwordStatus === 'configured'">
          <AppButton
            color="neutral"
            variant="ghost"
            data-test-id="settings-live-sharing-turn-password-clear"
            @click="clearPassword"
          >
            {{ common.clear }}
          </AppButton>
        </div>
      </div>
      <SettingsRow
        as="label"
        :label="messages.publicServers"
        :description="messages.publicServersDescription"
      >
        <AppSwitch
          v-model="preferences.publicServers"
          :label="messages.publicServers"
          data-test-id="settings-live-sharing-public"
        />
      </SettingsRow>
    </SettingsGroup>
  </SettingsSection>
</template>
