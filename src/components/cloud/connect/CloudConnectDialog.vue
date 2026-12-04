<script setup lang="ts">
import { RadioGroupItem, RadioGroupRoot } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { CLOUD_SOCIAL_PROVIDER_NAMES } from '@open-pencil/cloud/contract'
import { useMessages } from '@open-pencil/vue/i18n'

import {
  cloudAuthFailureMessage,
  type CloudAccountCredentials
} from '@/app/cloud/sessions/account-form'
import CloudAccountForm from '@/components/cloud/account/CloudAccountForm.vue'
import CloudProviderLogo from '@/components/cloud/account/CloudProviderLogo.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialogBody from '@/components/ui/dialog/AppDialogBody.vue'
import AppDialogFooter from '@/components/ui/dialog/AppDialogFooter.vue'
import AppDialogHeader from '@/components/ui/dialog/AppDialogHeader.vue'
import AppDialogRoot from '@/components/ui/dialog/AppDialogRoot.vue'
import AppCopyField from '@/components/ui/input/AppCopyField.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import cloudConnectTheme from '@/theme/cloud/connect'

import type {
  CloudAuthFailure,
  CloudConnectError,
  CloudConnectServer,
  CloudConnectStep,
  CloudServerKind,
  CloudSignInMethod
} from './types'

const cloudConnect = tv(cloudConnectTheme)

/**
 * Connecting the editor to an OpenPencil Cloud server and signing in: the server's address when
 * none was chosen yet, then email and password right here, or a provider in the browser. The
 * desktop app and other editors approve a one-time code in the browser for providers.
 *
 * Forevector: Figma has no such dialog, so it is made of Figma's dialog parts
 * (research/figma-overlays.md): the 320 dialog of Rename with a labelled 32px field, the title
 * naming the server, a problem said in the danger text colour under the field rather than in a
 * callout, providers as Figma's large secondary buttons, and Cancel then the action in the footer.
 */
const {
  step,
  official,
  choosing = true,
  server = null,
  error = null,
  failure = null,
  busy = false,
  email = '',
  resent = false,
  device = null,
  canGoBack = false,
  offersOwnServer = false
} = defineProps<{
  step: CloudConnectStep
  /** The hosted service's address, offered as the first choice. */
  official: string
  /** Whether to ask which server; false when the person already chose one. */
  choosing?: boolean
  /** The server that answered, once checked. */
  server?: CloudConnectServer | null
  error?: CloudConnectError | null
  /** Why the last email sign-in, sign-up, or resend failed. */
  failure?: CloudAuthFailure | null
  busy?: boolean
  /** Where the verification link went. */
  email?: string
  resent?: boolean
  /** The code the desktop app asks the person to confirm in the browser. */
  device?: { code: string; expiresIn: string } | null
  desktop?: boolean
  canGoBack?: boolean
  /**
   * Forevector: the dialog is on the team's server, and offers a company's own server as the other
   * way in.
   */
  offersOwnServer?: boolean
}>()

const open = defineModel<boolean>('open', { default: false })
const kind = defineModel<CloudServerKind>('kind', { default: 'official' })
const address = defineModel<string>('address', { default: '' })
const emit = defineEmits<{
  continue: []
  back: []
  signIn: [method: CloudSignInMethod]
  signInWithEmail: [credentials: CloudAccountCredentials]
  signUp: [credentials: CloudAccountCredentials]
  showSignUp: []
  verified: []
  resend: []
  forgotPassword: []
  reopenBrowser: []
  cancel: []
  ownServer: []
}>()

const FORM_ID = 'cloud-connect-account'
const ui = cloudConnect()
const t = useMessages('cloud/editor')
const portal = useMessages('cloud/portal')
const common = useMessages('common')
// Forevector: the prompt to create an account names the team server, as the heading does.
const newHere = computed(() =>
  server?.host ? t.value.newOnHost({ host: server.host }) : portal.value.newHere
)
const errors = computed<Record<CloudConnectError, { heading: string; description: string }>>(
  () => ({
    'invalid-address': {
      heading: t.value.errorInvalidAddressHeading,
      description: t.value.errorInvalidAddressDescription
    },
    unreachable: {
      heading: t.value.errorUnreachableHeading,
      description: t.value.errorUnreachableDescription
    },
    'not-cloud': {
      heading: t.value.errorNotCloudHeading,
      description: t.value.errorNotCloudDescription
    },
    'server-outdated': {
      heading: t.value.errorServerOutdatedHeading,
      description: t.value.errorServerOutdatedDescription
    },
    'editor-outdated': {
      heading: t.value.errorEditorOutdatedHeading,
      description: t.value.errorEditorOutdatedDescription
    },
    denied: { heading: t.value.errorDeniedHeading, description: t.value.errorDeniedDescription },
    expired: { heading: t.value.errorExpiredHeading, description: t.value.errorExpiredDescription },
    'sign-in-failed': {
      heading: t.value.errorSignInFailedHeading,
      description: t.value.errorSignInFailedDescription
    }
  })
)
const methodLabel = (method: CloudSignInMethod) =>
  method === 'email'
    ? t.value.continueWithEmail
    : t.value.continueWith({ provider: CLOUD_SOCIAL_PROVIDER_NAMES[method] })
const heading = computed(() => {
  switch (step) {
    case 'device':
      return t.value.deviceHeading
    case 'sign-in': {
      // Forevector: the title names the server, as the server's own sign-in page does.
      const name = kind.value === 'official' ? t.value.productName : server?.host
      return name ? t.value.signInHeading({ name }) : t.value.signIn
    }
    case 'sign-up':
      return portal.value.signUpTitle
    case 'verify':
      return portal.value.checkEmailTitle
    default:
      return choosing ? t.value.connectHeading : t.value.connectServerHeading
  }
})
// Forevector: the title names the server, so only steps that ask something of the person add a
// line under it.
const description = computed(() => {
  const host = server?.host
  switch (step) {
    case 'device':
      return host ? t.value.deviceDescription({ host }) : t.value.deviceDescriptionNoHost
    case 'verify':
      return `${t.value.verifyDescription({ email })} ${t.value.verifyNote}`
    case 'sign-in':
    case 'sign-up':
      return undefined
    default:
      return choosing ? t.value.connectDescription : undefined
  }
})
const failureMessage = computed(() =>
  failure ? cloudAuthFailureMessage(failure, portal.value) : null
)
const mode = computed(() => (step === 'sign-up' ? 'sign-up' : 'sign-in'))

function submitAccount(credentials: CloudAccountCredentials) {
  if (step === 'sign-up') emit('signUp', credentials)
  else emit('signInWithEmail', credentials)
}
</script>

<template>
  <AppDialogRoot v-model:open="open" size="sm">
    <AppDialogHeader :heading="heading" :description="description" />

    <AppDialogBody v-if="step === 'server' || step === 'checking'">
      <RadioGroupRoot v-if="choosing" v-model="kind" :aria-label="t.server" :class="ui.choices()">
        <RadioGroupItem value="official" :class="ui.choice()">
          <span :class="ui.choiceIcon()"><icon-lucide-cloud class="size-4" /></span>
          <span :class="ui.choiceBody()">
            <span :class="ui.choiceLabel()">{{ t.productName }}</span>
            <span :class="ui.choiceDescription()">{{
              t.officialDescription({ host: official })
            }}</span>
          </span>
          <span :class="ui.choiceMark()" aria-hidden="true" />
        </RadioGroupItem>
        <RadioGroupItem value="self-hosted" :class="ui.choice()">
          <span :class="ui.choiceIcon()"><icon-lucide-server class="size-4" /></span>
          <span :class="ui.choiceBody()">
            <span :class="ui.choiceLabel()">{{ t.selfHostedLabel }}</span>
            <span :class="ui.choiceDescription()">{{ t.selfHostedDescription }}</span>
          </span>
          <span :class="ui.choiceMark()" aria-hidden="true" />
        </RadioGroupItem>
      </RadioGroupRoot>
      <!-- Forevector: checking the team's server shows only that it is checking. -->
      <form
        v-if="kind === 'self-hosted' && (step === 'server' || !offersOwnServer)"
        :class="choosing ? ui.address() : ui.addressAlone()"
        novalidate
        @submit.prevent="emit('continue')"
      >
        <label for="cloud-server-address" :class="ui.addressLabel()">{{ t.serverAddress }}</label>
        <AppInput
          id="cloud-server-address"
          v-model="address"
          type="url"
          inputmode="url"
          autocomplete="url"
          placeholder="https://cloud.example.com"
          size="md"
          :autofocus="!choosing"
          :disabled="step === 'checking'"
          :aria-invalid="error ? true : undefined"
          :aria-describedby="error ? 'cloud-server-error' : undefined"
        />
      </form>
      <p v-else-if="!choosing && step === 'checking'" :class="ui.deviceStatus()" role="status">
        <icon-lucide-loader-circle :class="ui.spinner()" aria-hidden="true" />
        {{ t.checkingServer }}
      </p>
      <p v-if="error" id="cloud-server-error" :class="ui.error({ class: 'pt-2' })" role="alert">
        {{ errors[error].heading }}. {{ errors[error].description }}
      </p>
    </AppDialogBody>

    <AppDialogBody v-else-if="(step === 'sign-in' || step === 'sign-up') && server">
      <div :class="ui.stack()">
        <p v-if="error" :class="ui.error()" role="alert">
          {{ errors[error].heading }}. {{ errors[error].description }}
        </p>
        <p v-if="step === 'sign-up' && server.approvalRequired" :class="ui.note()">
          {{ portal.approvalDescription }}
        </p>
        <p v-if="failureMessage" :class="ui.error()" role="alert">{{ failureMessage }}</p>
        <div
          v-if="step === 'sign-in' && (server.methods.length || offersOwnServer)"
          :class="ui.methods()"
        >
          <AppButton
            v-for="method in server.methods"
            :key="method"
            size="md"
            variant="outline"
            class="w-full"
            :disabled="busy"
            @click="emit('signIn', method)"
          >
            <template #leading>
              <icon-lucide-mail v-if="method === 'email'" class="size-4" />
              <CloudProviderLogo v-else :provider="method" class="size-4" />
            </template>
            {{ methodLabel(method) }}
          </AppButton>
          <!-- Forevector: a company that runs its own server signs in there instead. -->
          <AppButton
            v-if="offersOwnServer"
            size="md"
            variant="outline"
            class="w-full"
            :disabled="busy"
            data-test-id="cloud-connect-own-server"
            @click="emit('ownServer')"
          >
            <template #leading><icon-lucide-server class="size-4" /></template>
            {{ t.useOwnServer }}
          </AppButton>
        </div>
        <div
          v-if="step === 'sign-in' && server.methods.length && server.emailPassword"
          :class="ui.divider()"
        >
          <span :class="ui.dividerLine()" />{{ portal.or }}<span :class="ui.dividerLine()" />
        </div>
        <CloudAccountForm
          v-if="server.emailPassword"
          :id="FORM_ID"
          :mode="mode"
          :minimum-password-length="server.emailPassword.minimumPasswordLength"
          :disabled="busy"
          @submit="submitAccount"
          @forgot-password="emit('forgotPassword')"
        />
        <p v-if="server.emailPassword?.signUp" :class="ui.switch()">
          {{ step === 'sign-up' ? portal.haveAccount : newHere }}
          <AppButton
            size="xs"
            variant="link"
            :disabled="busy"
            @click="step === 'sign-up' ? emit('back') : emit('showSignUp')"
          >
            {{ step === 'sign-up' ? portal.signIn : portal.createAnAccount }}
          </AppButton>
        </p>
      </div>
    </AppDialogBody>

    <AppDialogBody v-else-if="step === 'verify'">
      <div :class="ui.stack()">
        <p v-if="failure === 'email-not-verified'" :class="ui.error()" role="alert">
          {{ t.verifyNotYet }}
        </p>
        <p v-else-if="failureMessage" :class="ui.error()" role="alert">{{ failureMessage }}</p>
        <p :class="ui.switch()">
          {{ t.verifyNoEmail }}
          <AppButton size="xs" variant="link" :disabled="busy || resent" @click="emit('resend')">
            {{ resent ? portal.sent : portal.sendAgain }}
          </AppButton>
        </p>
      </div>
    </AppDialogBody>

    <AppDialogBody v-else-if="step === 'device' && device">
      <div :class="ui.device()">
        <p :class="ui.deviceLabel()">{{ t.yourCode }}</p>
        <AppCopyField
          :value="device.code"
          :copy-label="t.copyCode"
          :copied-label="common.copied"
          look="code"
        />
        <p :class="ui.deviceStatus()" role="status">
          <icon-lucide-loader-circle :class="ui.spinner()" aria-hidden="true" />
          {{ t.deviceWaiting({ duration: device.expiresIn }) }}
        </p>
      </div>
    </AppDialogBody>

    <AppDialogFooter>
      <AppButton v-if="canGoBack" :disabled="busy" @click="emit('back')">
        {{ common.back }}
      </AppButton>
      <AppButton v-else @click="emit('cancel')">{{ common.cancel }}</AppButton>

      <AppButton v-if="step === 'device'" variant="outline" @click="emit('reopenBrowser')">
        {{ t.openBrowserAgain }}
      </AppButton>
      <AppButton
        v-else-if="(step === 'sign-in' || step === 'sign-up') && server?.emailPassword"
        type="submit"
        :form="FORM_ID"
        color="primary"
        variant="solid"
        :loading="busy"
      >
        {{ step === 'sign-up' ? portal.createAccount : t.signIn }}
      </AppButton>
      <AppButton
        v-else-if="step === 'verify'"
        color="primary"
        variant="solid"
        :loading="busy"
        @click="emit('verified')"
      >
        {{ t.continue }}
      </AppButton>
      <AppButton
        v-else-if="step === 'server' || step === 'checking'"
        color="primary"
        variant="solid"
        :loading="step === 'checking'"
        :disabled="kind === 'self-hosted' && !address.trim()"
        @click="emit('continue')"
      >
        {{ t.continue }}
      </AppButton>
    </AppDialogFooter>
  </AppDialogRoot>
</template>
