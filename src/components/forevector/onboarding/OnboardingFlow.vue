<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  acceptCloudInvitation,
  CLOUD_INCLUDED,
  cloudInvitationOpen,
  dismissCloudInvitation,
  useOnboardingSignIn,
  useOnboardingTeam
} from '@/app/cloud/integration'
import { useOnboardingRecents } from '@/app/forevector/onboarding/start'
import {
  finishOnboarding,
  onboardingStep,
  showOnboardingStep
} from '@/app/forevector/onboarding/state'
import {
  furthestStep,
  onboardingPage,
  onboardingSteps,
  stepAfter,
  type OnboardingPage
} from '@/app/forevector/onboarding/steps'
// Forevector: the welcome file, made when the first run ends.
import { welcomeAfterFirstRun } from '@/app/forevector/welcome/file'
import { homeLocation } from '@/app/home/location'
import { openFileDialog } from '@/app/shell/menu/files'
import { activeTab, createDocumentTab } from '@/app/tabs'
import { CloudOnboardingSignIn as OnboardingSignIn } from '@/components/cloud/integration'

import OnboardingAI from './OnboardingAI.vue'
import OnboardingShell from './OnboardingShell.vue'
import OnboardingStart from './OnboardingStart.vue'
import OnboardingTeam from './OnboardingTeam.vue'

/**
 * Forevector: the first run, as Aura's SetupFlow: sign in, choose the team, connect AI, start. The
 * steps down the left open any step reached so far. Team is left out when there is nothing to
 * choose: an invitation names the team, going on without an account has none, and a single team
 * is chosen for the person. It shows only on Home, never over a file; a file opened from the
 * last step ends it.
 */
const files = useMessages('files')
const router = useRouter()
const signIn = useOnboardingSignIn()
const team = useOnboardingTeam()

/** An invitation seen while the flow is open; accepting it then puts the invitation away. */
const invited = shallowRef(false)
const skippedSignIn = shallowRef(false)
/** Something connected on the AI step, which then counts AI as set up. */
const aiConnected = shallowRef(false)

watch(
  signIn.invite,
  (invite) => {
    if (!invite) return
    invited.value = true
    // The flow's own sign-in step stands in for the invitation's dialog.
    cloudInvitationOpen.value = false
  },
  { immediate: true }
)

const steps = computed(() => {
  const listed = onboardingSteps({
    invited: invited.value,
    skippedSignIn: skippedSignIn.value,
    signedIn: team.signedIn.value,
    teams: team.checking.value ? null : team.teams.value.length,
    invitations: team.invitations.value.length
  })
  return CLOUD_INCLUDED ? listed : listed.filter((step) => step !== 'sign-in' && step !== 'team')
})
const page = computed(() => onboardingPage(onboardingStep.value))
if (!CLOUD_INCLUDED && page.value === 'sign-in') showOnboardingStep('ai')
const reached = shallowRef(new Set<OnboardingPage>([page.value]))
watch(page, (current) => {
  if (!reached.value.has(current)) reached.value = new Set([...reached.value, current])
})

const labels = computed<Record<OnboardingPage, string>>(() => ({
  'sign-in': files.value.onboardingStepSignIn,
  team: files.value.onboardingStepTeam,
  ai: files.value.onboardingStepAI,
  start: files.value.onboardingStepStart
}))
const nav = computed(() => steps.value.map((id) => ({ id, label: labels.value[id] })))
const current = computed(() => Math.max(0, steps.value.indexOf(page.value)))
const furthest = computed(() => Math.max(current.value, furthestStep(steps.value, reached.value)))

function next(from: OnboardingPage): void {
  showOnboardingStep(stepAfter(steps.value, from))
}

let passing = false

/** Past sign-in: an invitation is accepted, a single team chosen, then on to the next step. */
async function onSignedIn(): Promise<void> {
  if (passing) return
  passing = true
  skippedSignIn.value = false
  try {
    if (invited.value) await acceptCloudInvitation(router)
    // One team: Home opens on it, with nothing to choose, unless invitations to others wait.
    else if ((await team.loadInvitations()) === 0) {
      const [only, ...others] = team.teams.value
      if (only && others.length === 0) team.choose(only.id)
    }
  } finally {
    passing = false
  }
  next('sign-in')
}

function skipSignIn(): void {
  if (invited.value) dismissCloudInvitation()
  skippedSignIn.value = true
  next('sign-in')
}

// Signed in already, as on the server's own editor or back from its sign-in pages, there is
// nothing to do on the first step, unless the person came back to it.
watch(
  team.signedIn,
  (isSignedIn) => {
    if (isSignedIn && onboardingStep.value === 'sign-in' && reached.value.size === 1) {
      void onSignedIn()
    }
  },
  { immediate: true }
)

function openStep(index: number): void {
  const target = steps.value[index]
  if (target && target !== page.value) showOnboardingStep(target)
}

// Only Home: a file in front hides the flow, and one opened from the last step ends it.
const onHome = computed(() => !activeTab.value || activeTab.value.kind === 'home')
watch(onHome, (home) => {
  if (!home && page.value === 'start') {
    finishOnboarding({ aiConnected: aiConnected.value })
    welcomeAfterFirstRun({ open: false })
  }
})

const recents = useOnboardingRecents({
  serverId: team.serverId,
  teamId: computed(() => {
    const location = homeLocation.value
    return team.signedIn.value && location.kind === 'workspace' ? location.id : null
  }),
  goTo: (path) => void router.push(path)
})
const teamName = computed(() => {
  const location = homeLocation.value
  if (!recents.team.value || location.kind !== 'workspace') return null
  return team.teams.value.find((workspace) => workspace.id === location.id)?.name ?? null
})
function ownerName(id: string | null): string | null {
  if (id && id === team.account.value?.id) return files.value.onboardingYou
  return recents.ownerName(id)
}

function newFile(): void {
  createDocumentTab('design')
}

function goHome(): void {
  finishOnboarding({ aiConnected: aiConnected.value })
  // Forevector: the welcome file opens next, once.
  welcomeAfterFirstRun({ open: true })
}
</script>

<template>
  <OnboardingShell
    v-if="onHome"
    :steps="nav"
    :current="current"
    :furthest="furthest"
    :page-key="onboardingStep"
    @step="openStep"
  >
    <OnboardingSignIn
      v-if="page === 'sign-in'"
      :sign-in="signIn"
      @signed-in="onSignedIn"
      @skip="skipSignIn"
    />
    <OnboardingTeam
      v-else-if="page === 'team'"
      :team="team"
      @chosen="next('team')"
      @skip="next('team')"
    />
    <OnboardingAI v-else-if="page === 'ai'" @next="next('ai')" @connected="aiConnected = true" />
    <OnboardingStart
      v-else
      :files="recents.files.value"
      :team="teamName"
      :owner-name="ownerName"
      @choose="openFileDialog"
      @new-file="newFile"
      @home="goHome"
    />
  </OnboardingShell>
</template>
