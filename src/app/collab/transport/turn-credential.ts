import { credentialRef } from '@/app/settings/credentials/reference'

/**
 * Forevector: the password of the TURN server a person entered for live sharing, kept in the
 * credential store rather than with the rest of their peer-to-peer settings.
 */
export const TURN_CREDENTIAL = credentialRef('forevector-collab', 'turn-credential')
