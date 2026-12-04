/**
 * Forevector: Remove background on this Mac. The desktop app asks Apple's Vision framework for
 * the image's subject, on the device and without a network (`desktop/src/images`); the image
 * crosses as a raw body, and the PNG comes back the same way.
 */
import { invoke } from '@tauri-apps/api/core'

import { IS_TAURI } from '@open-pencil/core/constants'
import { errorMessage } from '@open-pencil/std/errors'

import { BackgroundNoSubjectError, BackgroundUnavailableError } from './types'

/** The desktop's messages for the failures the editor tells apart (`RemoveBackgroundError`). */
const NO_SUBJECT = 'no subject was found in the image'
const UNAVAILABLE = 'this Mac cannot remove backgrounds'

let availability: Promise<boolean> | null = null

/** Whether this device removes backgrounds itself: the desktop app on macOS 14 or later. */
export function deviceBackgroundAvailable(): Promise<boolean> {
  if (!IS_TAURI) return Promise.resolve(false)
  availability ??= invoke<boolean>('image_remove_background_available').catch(() => false)
  return availability
}

/** `image` without its background, as PNG at its own size, made on this Mac. */
export async function removeBackgroundOnDevice(image: Uint8Array): Promise<Uint8Array> {
  if (!(await deviceBackgroundAvailable())) throw new BackgroundUnavailableError()
  try {
    return new Uint8Array(await invoke<ArrayBuffer>('image_remove_background', image))
  } catch (error) {
    const message = errorMessage(error)
    if (message === NO_SUBJECT) throw new BackgroundNoSubjectError()
    if (message === UNAVAILABLE) throw new BackgroundUnavailableError()
    throw new Error(message)
  }
}
