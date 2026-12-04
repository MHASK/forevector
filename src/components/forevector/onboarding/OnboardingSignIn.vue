<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import IconGoogleColor from '~icons/ai/google-color'

import { CLOUD_SOCIAL_PROVIDER_NAMES } from '@open-pencil/cloud/contract'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import type { CloudSignInMethod } from '@/app/cloud/sessions/sign-in'
import type { OnboardingSignIn } from '@/app/forevector/onboarding/sign-in'
import { openExternalLink } from '@/app/shell/ui'
import CloudProviderLogo from '@/components/cloud/account/CloudProviderLogo.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import { onboardingAlert } from '@/theme/forevector/onboarding'

import OnboardingHeader from './OnboardingHeader.vue'
import OnboardingRow from './OnboardingRow.vue'
import OnboardingServer from './OnboardingServer.vue'
import { onboarding } from './ui'

/**
 * Forevector: the first step, as Aura's SignInScreen: a row for each way the server offers, which
 * waits for the browser with its code, and a company's own server; then Skip for now. A server out
 * of reach says so with Try again. An invitation names its team and who sent it. The person signs
 * in on the server's pages; this app never takes a password.
 */
const { signIn } = defineProps<{ signIn: OnboardingSignIn }>()
const emit = defineEmits<{ 'signed-in': []; skip: [] }>()
const files = useMessages('files')
const cloud = useMessages('cloud/editor')
const portal = useMessages('cloud/portal')
const common = useMessages('common')
const ui = onboarding()
/** The company server's address, asked on a page of its own. */
const page = shallowRef<'main' | 'server'>('main')

const busy = computed(() => signIn.active.value !== null)
const failures = {
  denied: () => cloud.value.errorDeniedDescription,
  expired: () => cloud.value.errorExpiredDescription,
  'sign-in-failed': () => cloud.value.errorSignInFailedDescription
} as const

const title = computed(() => {
  const invite = signIn.invite.value
  return invite
    ? files.value.onboardingJoinTeam({ team: invite.team })
    : files.value.onboardingWelcome
})
const description = computed(() => {
  const invite = signIn.invite.value
  if (invite) {
    const { team, inviter, email } = invite
    return files.value.onboardingInvitedDetail({ team, inviter, email })
  }
  const host = signIn.host.value
  return host
    ? files.value.onboardingSignInDetail({ host })
    : files.value.onboardingSignInDetailNoServer
})

function label(method: CloudSignInMethod): string {
  return method === 'email'
    ? cloud.value.continueWithEmail
    : cloud.value.continueWith({ provider: CLOUD_SOCIAL_PROVIDER_NAMES[method] })
}

/** The row that says the person is signed in: the way they used, else the first. */
function signedInRow(method: CloudSignInMethod): boolean {
  if (!signIn.signedIn.value) return false
  return (signIn.used.value ?? signIn.methods.value[0]) === method
}

async function choose(method: CloudSignInMethod): Promise<void> {
  if (signIn.active.value === method) {
    signIn.cancel()
    return
  }
  if (await signIn.begin(method)) emit('signed-in')
}

/** The sentence saying what signing in agrees to, split so its documents can be links. */
const legal = computed(() => {
  const documents = signIn.legal.value
  const host = signIn.host.value
  if (!documents || !host || (!documents.termsURL && !documents.privacyURL)) return null
  const links = { terms: '{terms}', privacy: '{privacy}', host }
  const agree = documents.privacyURL
    ? files.value.onboardingAgreeTermsAndPrivacy
    : files.value.onboardingAgreeTerms
  const text = (documents.termsURL ? agree : files.value.onboardingAgreePrivacy)(links)
  return text.split(/(\{terms\}|\{privacy\})/).map((part) => {
    if (part === '{terms}' && documents.termsURL)
      return { text: portal.value.termsOfService, href: documents.termsURL }
    if (part === '{privacy}' && documents.privacyURL)
      return { text: portal.value.privacyPolicy, href: documents.privacyURL }
    return { text: part, href: null }
  })
})
</script>

<template>
  <OnboardingServer v-if="page === 'server'" :sign-in="signIn" @back="page = 'main'" />

  <template v-else>
    <OnboardingHeader :title="title" :description="description" />

    <div v-if="signIn.methods.value.length || signIn.offersOwnServer.value" :class="ui.rows()">
      <OnboardingRow
        v-for="method in signIn.methods.value"
        :key="method"
        :label="label(method)"
        :end="signIn.active.value === method ? 'none' : signedInRow(method) ? 'done' : 'external'"
        :disabled="signIn.signedIn.value"
        :blocked="busy && signIn.active.value !== method"
        v-test-id="`onboarding-sign-in-${method}`"
        @click="choose(method)"
      >
        <template #icon>
          <IconGoogleColor v-if="method === 'google'" />
          <icon-lucide-mail v-else-if="method === 'email'" />
          <CloudProviderLogo v-else :provider="method" />
        </template>
        <template v-if="signIn.active.value === method" #note>
          <icon-lucide-loader-circle
            class="size-2.5 shrink-0 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />{{ files.onboardingWaitingForBrowser }}
        </template>
        <template v-else-if="signedInRow(method)" #note>{{ files.onboardingSignedIn }}</template>
      </OnboardingRow>
      <OnboardingRow
        v-if="signIn.offersOwnServer.value"
        :label="cloud.useOwnServer"
        :blocked="busy"
        data-test-id="onboarding-own-server"
        @click="page = 'server'"
      >
        <template #icon><icon-lucide-server /></template>
      </OnboardingRow>
    </div>

    <div v-if="signIn.code.value" :class="ui.inline()" role="status">
      <small :class="ui.small()">
        {{ files.onboardingApproveInBrowser }}
        <span :class="ui.code()">{{ signIn.code.value }}</span>
      </small>
      <AppButton variant="ghost" size="xs" data-test-id="onboarding-cancel" @click="signIn.cancel">
        {{ common.cancel }}
      </AppButton>
    </div>

    <AppAlert
      v-if="signIn.failure.value"
      tone="error"
      :heading="failures[signIn.failure.value]()"
      :ui="onboardingAlert"
    />

    <template v-if="signIn.unreachable.value && signIn.host.value">
      <AppAlert
        tone="error"
        :heading="files.onboardingOffline({ host: signIn.host.value })"
        :ui="onboardingAlert"
        data-test-id="onboarding-offline"
      />
      <div :class="ui.inline()">
        <AppButton
          variant="outline"
          size="md"
          data-test-id="onboarding-retry"
          @click="signIn.retry"
        >
          <template #leading><icon-lucide-refresh-cw /></template>
          {{ cloud.tryAgain }}
        </AppButton>
        <AppButton
          variant="outline"
          size="md"
          data-test-id="onboarding-skip-sign-in"
          @click="emit('skip')"
        >
          {{ files.onboardingSkipForNow }}
        </AppButton>
      </div>
    </template>

    <template v-else>
      <div :class="ui.inline()">
        <AppButton
          variant="outline"
          size="md"
          :disabled="busy"
          data-test-id="onboarding-skip-sign-in"
          @click="signIn.signedIn.value ? emit('signed-in') : emit('skip')"
        >
          {{ signIn.signedIn.value ? cloud.continue : files.onboardingSkipForNow }}
        </AppButton>
        <small v-if="!signIn.signedIn.value" :class="ui.small()">
          {{ signIn.invite.value ? files.onboardingJoinLater : files.onboardingSkipSignInNote }}
        </small>
      </div>
      <small v-if="legal" :class="ui.small()" data-test-id="onboarding-legal">
        <template v-for="(part, index) in legal" :key="index">
          <button
            v-if="part.href"
            type="button"
            :class="ui.legalLink()"
            @click="openExternalLink(part.href)"
            v-text="part.text"
          />
          <template v-else>{{ part.text }}</template>
        </template>
      </small>
    </template>
  </template>
</template>
