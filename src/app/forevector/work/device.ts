/**
 * Forevector: this device's id for work: which device runs an agent, and which device a claim
 * came from. Random, made once, and kept in this browser profile.
 */
import { useLocalStorage } from '@vueuse/core'

import { randomHex } from '@open-pencil/std/random'

const DEVICE_KEY = 'forevector:work:device'
const DEVICE_ID = /^[0-9a-f]{16,64}$/

export function workDeviceId(): string {
  const kept = useLocalStorage(DEVICE_KEY, '')
  if (!DEVICE_ID.test(kept.value)) kept.value = randomHex(16)
  return kept.value
}
