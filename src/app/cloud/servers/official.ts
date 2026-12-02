import { computed } from 'vue'

import { FOREVECTOR_SELF_HOSTED_ONLY } from '@/constants'

import { cloudServers } from './store'

/** Whether this install has an account on OpenPencil Cloud, the official server. */
export const officialCloudSignedIn = computed(
  () =>
    // Forevector: never; the hosted server is not used.
    !FOREVECTOR_SELF_HOSTED_ONLY &&
    cloudServers.value.some((server) => server.kind === 'official' && server.account !== null)
)
