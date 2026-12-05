import type { AIProviderID } from '@onnich/core/constants'

/**
 * The provider whose models a Cloud workspace's plan pays for, through the AI service the Home
 * server advertises. Its catalog, not the provider definition, names the models.
 */
export const ONNICH_AI_PROVIDER = 'onnich' as const satisfies AIProviderID
