/**
 * Forevector: the keys image generation uses. OpenAI and Google take the key a Models connection
 * to that service already holds, and Recraft and fal.ai the one Integrations keeps for them,
 * which vectorizing shares, so each service has one key however many features use it.
 */
import {
  modelConnectionCredentialStatus,
  resolveModelConnectionAPIKey
} from '@/app/ai/models/runtime'
import { aiModelSettings } from '@/app/ai/models/store'
import type { AIModelConnection } from '@/app/ai/models/types'
import {
  resolveVectorizeCredential,
  vectorizeCredentialStatus
} from '@/app/editor/vectorize/credentials'
import type { CredentialStatus } from '@/app/settings/credentials/types'

import { chosenGoogleImageModel, chosenImageProviderID } from './preferences'
import { getImageProvider, imageProviderDefinition } from './providers'
import {
  IMAGE_PROVIDER_IDS,
  ImageGenerationKeyMissingError,
  type ImageProvider,
  type ImageProviderID
} from './types'

/** The Models connections that reach `id`'s own API, not a compatible endpoint elsewhere. */
function serviceConnections(id: 'openai' | 'google'): AIModelConnection[] {
  return aiModelSettings.value.connections.filter(
    (connection) => connection.providerID === id && !connection.customBaseURL.trim()
  )
}

/** The key for `id`, or null when the person has saved none. */
export async function resolveImageProviderKey(id: ImageProviderID): Promise<string | null> {
  if (id === 'recraft' || id === 'fal') return resolveVectorizeCredential(id)
  for (const connection of serviceConnections(id)) {
    const key = await resolveModelConnectionAPIKey(connection.id)
    if (key) return key
  }
  return null
}

/** Whether `id` has a key saved, for Settings and the dialog. */
export async function imageProviderKeyStatus(id: ImageProviderID): Promise<CredentialStatus> {
  if (id === 'recraft' || id === 'fal') return vectorizeCredentialStatus(id)
  let status: CredentialStatus = 'missing'
  for (const connection of serviceConnections(id)) {
    status = await modelConnectionCredentialStatus(connection.id)
    if (status === 'configured') return status
  }
  return status
}

/**
 * The service a picture is made with and its key: the one the person picked, or, until they
 * pick one, the first that has a key. Throws `ImageGenerationKeyMissingError` without one.
 */
export async function activeImageProvider(): Promise<{ provider: ImageProvider; apiKey: string }> {
  const chosen = chosenImageProviderID.value
  for (const id of chosen ? [chosen] : IMAGE_PROVIDER_IDS) {
    const apiKey = await resolveImageProviderKey(id)
    if (apiKey) return { provider: getImageProvider(id, chosenGoogleImageModel.value), apiKey }
  }
  throw new ImageGenerationKeyMissingError(imageProviderDefinition(chosen ?? 'openai'))
}
