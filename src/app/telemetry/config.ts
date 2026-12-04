import { FOREVECTOR_SELF_HOSTED_ONLY } from '@/constants'

/**
 * Whether this build may send anything. Only official release builds set the flag, so forks,
 * self-built apps, dev servers, and tests send no pings or usage stats.
 */
export const FEEDBACK_ENABLED: boolean =
  import.meta.env.PROD &&
  import.meta.env.VITE_OPENPENCIL_FEEDBACK === 'on' &&
  // Forevector: off until our own server takes stats; the feedback service is someone else's.
  !FOREVECTOR_SELF_HOSTED_ONLY
