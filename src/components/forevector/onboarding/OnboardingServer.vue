<script setup lang="ts">
import { computed, shallowRef, useId } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { cloudServerHost, normalizeCloudServerURL } from '@/app/cloud/servers/address'
import type { OnboardingServerCheck, OnboardingSignIn } from '@/app/forevector/onboarding/sign-in'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppInput from '@/components/ui/input/AppInput.vue'

import OnboardingHeader from './OnboardingHeader.vue'
import { onboarding } from './ui'

/**
 * Forevector: a company's own server, asked on a page of the sign-in step as Aura asks for a key
 * (`ConnectAgentScreen.tsx`, its `.ui-onboarding-form`): the address, then Continue and Back. An
 * address that answers becomes the server the step signs in to.
 */
const { signIn } = defineProps<{ signIn: OnboardingSignIn }>()
const emit = defineEmits<{ back: [] }>()
const files = useMessages('files')
const cloud = useMessages('cloud/editor')
const common = useMessages('common')
const ui = onboarding()
const id = useId()

const address = shallowRef('')
const checking = shallowRef(false)
const problem = shallowRef<Exclude<OnboardingServerCheck, 'ok'> | null>(null)

const message = computed(() => {
  if (problem.value === 'invalid') return files.value.onboardingServerInvalid
  if (problem.value !== 'unreachable') return files.value.onboardingServerNote
  const url = normalizeCloudServerURL(address.value)
  return files.value.onboardingServerUnreachable({
    host: url ? cloudServerHost(url) : address.value.trim()
  })
})

async function submit(): Promise<void> {
  if (checking.value) return
  checking.value = true
  problem.value = null
  const result = await signIn.useServer(address.value)
  checking.value = false
  if (result === 'ok') emit('back')
  else problem.value = result
}
</script>

<template>
  <OnboardingHeader :title="cloud.useOwnServer" :description="files.onboardingServerDetail" />
  <form :class="ui.form()" data-test-id="onboarding-server" @submit.prevent="submit">
    <div :class="ui.field()">
      <label :for="id" :class="ui.label()">{{ cloud.serverAddress }}</label>
      <AppInput
        :id="id"
        v-model="address"
        size="md"
        autofocus
        placeholder="design.example.com"
        :state="problem ? 'invalid' : 'idle'"
        :aria-describedby="`${id}-note`"
        data-test-id="onboarding-server-address"
      />
      <small :id="`${id}-note`" :class="ui.small()" :role="problem ? 'alert' : undefined">
        {{ message }}
      </small>
    </div>
    <div :class="ui.inline()">
      <AppButton
        type="submit"
        color="primary"
        variant="solid"
        size="md"
        :loading="checking"
        :disabled="!address.trim()"
        data-test-id="onboarding-server-continue"
      >
        {{ cloud.continue }}
      </AppButton>
      <AppButton
        variant="ghost"
        size="md"
        data-test-id="onboarding-server-back"
        @click="emit('back')"
      >
        {{ common.back }}
      </AppButton>
    </div>
  </form>
</template>
