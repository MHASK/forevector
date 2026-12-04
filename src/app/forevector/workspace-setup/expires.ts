import { useNow } from '@vueuse/core'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { useLocale } from '@open-pencil/vue/i18n'

const HOUR = 3_600_000
const DAY = 24 * HOUR

/**
 * Forevector: how long an invitation has left, in whole days, or in hours on its last day, as
 * "6 days" or "5 hours" in the person's language; empty without an expiry.
 */
export function invitationTimeLeft(expiresAt: string, now: number, locale: string): string {
  const left = Date.parse(expiresAt) - now
  if (Number.isNaN(left)) return ''
  const days = left >= DAY
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: days ? 'day' : 'hour',
    unitDisplay: 'long'
  }).format(Math.max(1, Math.ceil(left / (days ? DAY : HOUR))))
}

/** The time an invitation has left, kept current by the minute. */
export function useInvitationTimeLeft(expiresAt: MaybeRefOrGetter<string | null | undefined>) {
  const { locale } = useLocale()
  const now = useNow({ interval: 60_000 })
  return computed(() => {
    const value = toValue(expiresAt)
    return value ? invitationTimeLeft(value, now.value.getTime(), locale.value) : ''
  })
}
