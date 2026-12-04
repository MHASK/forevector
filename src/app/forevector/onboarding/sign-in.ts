import { computed, onScopeDispose, shallowRef, watch } from 'vue'

import type { CloudAuthentication, CloudDiscovery } from '@open-pencil/cloud/contract'

import { cloudInvitation } from '@/app/cloud/invitations/flow'
import { cloudServerHost, normalizeCloudServerURL } from '@/app/cloud/servers/address'
import {
  addCloudServer,
  cloudServers,
  homeCloudServer,
  showCloudServerOnHome
} from '@/app/cloud/servers/store'
import {
  cloudConnection,
  cloudFetch,
  discoverCloudServer,
  refreshCloudConnection
} from '@/app/cloud/sessions/connection'
import { createCloudDeviceSignIn } from '@/app/cloud/sessions/device'
import {
  cloudSignInRoute,
  redirectToCloudSignIn,
  type CloudSignInMethod
} from '@/app/cloud/sessions/sign-in'
import { FOREVECTOR_TEAM_SERVER_URL, IS_CLOUD_SITE } from '@/constants'

/** Why the last sign-in did not finish, as the connect dialog words it. */
export type OnboardingSignInFailure = 'denied' | 'expired' | 'sign-in-failed'

/** What checking a company's server address found. */
export type OnboardingServerCheck = 'ok' | 'invalid' | 'unreachable'

const TEAM_SERVER_URL = normalizeCloudServerURL(FOREVECTOR_TEAM_SERVER_URL)

/**
 * The ways in a server offers: each social provider it names, or, with none, its own sign-in
 * page. Either way the person signs in on the server's pages in the browser; this app never takes
 * a password.
 */
export function signInMethods(
  authentication: Pick<CloudAuthentication, 'socialProviders' | 'emailPassword'> | null
): CloudSignInMethod[] {
  if (!authentication) return []
  if (authentication.socialProviders.length > 0) return [...authentication.socialProviders]
  return authentication.emailPassword?.signIn ? ['email'] : []
}

/**
 * Forevector: the first step, as Aura's SignInScreen: one row for each way the server offers,
 * approved in the browser with a code on the desktop, or on the server's own pages in a browser.
 * The server is the one an invitation names, else one the person chose on this step, else the
 * one Home shows, else the team's server this build names. A company that runs its own server
 * gives its address here instead of in the connect dialog.
 */
export function useOnboardingSignIn() {
  /** A company's own server, given on this step. */
  const chosen = shallowRef<string | null>(null)
  const discovery = shallowRef<CloudDiscovery | null>(null)
  const unreachable = shallowRef(false)
  /** Counts the person's Try again, so the server is asked once more. */
  const attempts = shallowRef(0)
  const active = shallowRef<CloudSignInMethod | null>(null)
  /** The way the person last signed in here, which its row then names. */
  const used = shallowRef<CloudSignInMethod | null>(null)
  const failure = shallowRef<OnboardingSignInFailure | null>(null)
  const device = createCloudDeviceSignIn()
  let attempt = 0

  /** An invitation to a team: its name, who invited, and the address it was sent to. */
  const invite = computed(() => {
    const invitation = cloudInvitation.value
    if (invitation?.kind !== 'workspace') return null
    return {
      team: invitation.workspaceName,
      inviter: invitation.inviterName,
      email: invitation.recipientHint,
      // The server the invitation came from: one already added, else its host over HTTPS.
      url:
        cloudServers.value.find((server) => cloudServerHost(server.url) === invitation.host)?.url ??
        normalizeCloudServerURL(invitation.host)
    }
  })

  const url = computed(
    () => invite.value?.url ?? chosen.value ?? homeCloudServer.value?.url ?? TEAM_SERVER_URL
  )

  watch(
    [url, attempts],
    async ([address]) => {
      discovery.value = null
      unreachable.value = false
      if (!address) return
      try {
        // Asked again on Try again, whatever an earlier failure said.
        const found = await discoverCloudServer(address, { now: true })
        if (address === url.value) discovery.value = found
      } catch {
        if (address === url.value) unreachable.value = true
      }
    },
    { immediate: true }
  )

  const serverId = computed(
    () => cloudServers.value.find((server) => server.url === url.value)?.id ?? null
  )
  const signedIn = computed(() =>
    serverId.value ? cloudConnection(serverId.value).state === 'signed-in' : false
  )

  /** The code to approve in the browser while the desktop waits for it. */
  const code = computed(() => {
    const state = device.state.value
    return state.status === 'waiting' ? state.code : null
  })

  async function begin(method: CloudSignInMethod): Promise<boolean> {
    const address = url.value
    const found = discovery.value
    if (!address || !found) return false
    const current = ++attempt
    failure.value = null
    active.value = method
    const server = await addCloudServer({ kind: 'self-hosted', url: address })
    if (current !== attempt) return false
    if (cloudSignInRoute(found) === 'redirect') {
      redirectToCloudSignIn(server.id, found, { method })
      return false
    }
    const done = await device.start(server.id, found, cloudFetch)
    if (current !== attempt) return false
    active.value = null
    if (done) {
      used.value = method
      // The server signed in to is the one Home shows, as signing in from Home makes it.
      showCloudServerOnHome(server.id)
      await refreshCloudConnection(server)
      return true
    }
    const outcome = device.state.value.status
    if (outcome !== 'idle') {
      failure.value = outcome === 'denied' || outcome === 'expired' ? outcome : 'sign-in-failed'
    }
    return false
  }

  function cancel(): void {
    attempt++
    device.cancel()
    active.value = null
  }

  /** Asks the server again after it could not be reached. */
  function retry(): void {
    attempts.value++
  }

  /** Checks a company server's address and, when it answers, signs in there instead. */
  async function useServer(input: string): Promise<OnboardingServerCheck> {
    const address = normalizeCloudServerURL(input)
    if (!address) return 'invalid'
    try {
      await discoverCloudServer(address, { now: true })
    } catch {
      return 'unreachable'
    }
    cancel()
    failure.value = null
    chosen.value = address
    return 'ok'
  }

  onScopeDispose(cancel)

  return {
    /** The server's address without its scheme, for saying which server this is. */
    host: computed(() => (url.value ? cloudServerHost(url.value) : null)),
    checking: computed(() => url.value !== null && !discovery.value && !unreachable.value),
    unreachable: computed(() => unreachable.value),
    methods: computed(() => signInMethods(discovery.value?.authentication ?? null)),
    legal: computed(() => discovery.value?.legal ?? null),
    /** A company's own server is offered except where this editor is a server's own. */
    offersOwnServer: computed(() => !IS_CLOUD_SITE && !invite.value),
    invite,
    signedIn,
    active: computed(() => active.value),
    used: computed(() => used.value),
    code,
    failure: computed(() => failure.value),
    begin,
    cancel,
    retry,
    useServer
  }
}

export type OnboardingSignIn = ReturnType<typeof useOnboardingSignIn>
