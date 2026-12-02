import { AI_PROVIDERS, providerKind } from '@open-pencil/core/constants'

import { aiModelSettings, modelConnectionCredentialRef } from '@/app/ai/models'
import { TURN_CREDENTIAL } from '@/app/collab/transport/turn-credential'
import { VECTORIZE_CREDENTIAL_REFS } from '@/app/editor/vectorize/credentials'
import { mcpConnectionSettings, mcpConnectionCredentialRef } from '@/app/integrations/mcp'
import { storageCredentialRefs, storageProviderRegistry } from '@/app/integrations/storage'
import {
  EXA_CREDENTIAL,
  PEXELS_CREDENTIAL,
  UNSPLASH_CREDENTIAL,
  providerCredentialRef
} from '@/app/settings/credentials/migration'
import { credentialKey } from '@/app/settings/credentials/reference'

import { setBrowserCredentialPersistence } from './app'
import type { CredentialRef } from './types'

function uniqueCredentialRefs(references: CredentialRef[]): CredentialRef[] {
  return [...new Map(references.map((reference) => [credentialKey(reference), reference])).values()]
}

export function appCredentialRefs(): CredentialRef[] {
  const legacyAIRefs = AI_PROVIDERS.filter((provider) => providerKind(provider.id) !== 'acp').map(
    (provider) => providerCredentialRef(provider.id)
  )
  const modelConnectionRefs = aiModelSettings.value.connections
    .filter((connection) => providerKind(connection.providerID) !== 'acp')
    .map(modelConnectionCredentialRef)
  const storageCredentials = storageProviderRegistry
    .list()
    .flatMap((provider) => storageCredentialRefs(provider.id))
  return uniqueCredentialRefs([
    ...legacyAIRefs,
    ...modelConnectionRefs,
    PEXELS_CREDENTIAL,
    UNSPLASH_CREDENTIAL,
    EXA_CREDENTIAL,
    ...VECTORIZE_CREDENTIAL_REFS,
    ...mcpConnectionSettings.value.connections.map((connection) =>
      mcpConnectionCredentialRef(connection.id)
    ),
    ...storageCredentials,
    // Forevector: the TURN password for live sharing.
    TURN_CREDENTIAL
  ])
}

export function setAppCredentialPersistence(remembered: boolean): Promise<void> {
  return setBrowserCredentialPersistence(remembered, appCredentialRefs())
}
