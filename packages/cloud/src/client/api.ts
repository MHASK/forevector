import type { CloudFetch } from '#cloud/client/discovery'
import {
  ROOM_PROTOCOL_HEADER,
  sendsTokenSafely,
  type AccountEntitlements,
  type BillingToken,
  type CloudSession,
  type ServicesToken
} from '#cloud/contract'

import { anySignal, DEADLINE_MS } from '@onnich/std/timing'

import { createCommentRequests, createSharedCommentRequests } from './comments'
import { createCommunityRequests } from './community'
import { createCloudContractClient } from './contract'
import { createDocumentRequests } from './documents'
import { createImageRequests } from './images'
import { createLibraryRequests } from './libraries'
import { CloudAPIError } from './response'
// Passes to the peer-to-peer rooms of a project's files.
import { createRoomPassRequests } from './room-passes'
import { createRoomProtocolRequests } from './room-protocol'
import { createSharingRequests } from './sharing'
import { createTeamRequests } from './teams'
import { createVersionRequests } from './versions'
import { createWorkRequests } from './work'
import { createWorkspaceRequests } from './workspaces'

export { CloudAPIError } from './response'
export type { CloudUpload } from './documents'

export type CloudRequestOptions = {
  fetch?: CloudFetch
  signal?: AbortSignal
  accessToken?: string
  /**
   * The latest room protocol this editor opens team files' rooms with, named on every
   * request (`ROOM_PROTOCOL_HEADER`). Only for servers whose discovery names room protocols:
   * an older one's CORS would refuse the header.
   */
  roomProtocol?: number
}

function apiURL(baseURL: string): string {
  const url = new URL(baseURL)
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    // The server product's name, here and below.
    throw new CloudAPIError('Onnich Cloud API URL must use HTTP or HTTPS', 0)
  }
  url.pathname = url.pathname.replace(/\/$/, '')
  url.search = ''
  url.hash = ''
  return url.href
}

/**
 * How long one Cloud API request may take. Some do real work on the server, such as saving a
 * revision or deleting an account, and bytes go to storage directly, so a JSON call past this has
 * hung rather than run slowly.
 */
const API_DEADLINE_MS = DEADLINE_MS.slowRequest

/** `fetch`, with each request bounded by its own deadline as well as the caller's signal. */
function boundedFetch(fetch: CloudFetch = globalThis.fetch): CloudFetch {
  return (input, init) =>
    fetch(input, {
      ...init,
      signal: anySignal([init?.signal, AbortSignal.timeout(API_DEADLINE_MS)])
    })
}

export function createCloudAPIClient(baseURL: string, options: CloudRequestOptions = {}) {
  // An access token goes only where nobody between can read it, as services tokens do.
  if (options.accessToken && !sendsTokenSafely(apiURL(baseURL))) {
    throw new CloudAPIError('Onnich Cloud takes an access token only over HTTPS', 0)
  }
  const contract = createCloudContractClient(apiURL(baseURL), {
    fetch: boundedFetch(options.fetch),
    headers: {
      ...(options.accessToken && { Authorization: `Bearer ${options.accessToken}` }),
      ...(options.roomProtocol && { [ROOM_PROTOCOL_HEADER]: String(options.roomProtocol) })
    },
    signal: options.signal
  })

  return {
    async getSession(): Promise<CloudSession | null> {
      try {
        return await contract.session.session()
      } catch (error) {
        if (error instanceof CloudAPIError && error.status === 401) return null
        throw error
      }
    },
    /** A short-lived token for the deployment's services, on the workspace's behalf. */
    requestServicesToken(workspaceId: string): Promise<ServicesToken> {
      return contract.session.servicesToken({ body: { workspaceId } })
    },
    /** A short-lived token for the deployment's billing, for the signed-in person's own account. */
    requestBillingToken(): Promise<BillingToken> {
      return contract.session.billingToken()
    },
    /** The signed-in account's plan, and the storage its workspaces hold together. */
    async getAccountEntitlements(): Promise<AccountEntitlements> {
      return (await contract.session.accountEntitlements()).entitlements
    },
    ...createWorkspaceRequests(contract.workspaces, contract.documents),
    ...createImageRequests(contract.documents, contract.publicSharing),
    ...createDocumentRequests(contract.documents, contract.sharing),
    ...createVersionRequests(contract.versions),
    ...createLibraryRequests(contract.libraries),
    ...createCommentRequests(contract.comments),
    ...createSharedCommentRequests(contract.sharedComments),
    ...createSharingRequests(contract.sharing, contract.publicSharing),
    ...createCommunityRequests(contract.community),
    // Teams, projects, groups, workspace sign-in, invite links, and the audit log.
    ...createTeamRequests(contract.teams),
    // The server's copy of each project's work space.
    ...createWorkRequests(contract.work),
    // Passes to the peer-to-peer rooms of a project's files.
    ...createRoomPassRequests(contract.roomPasses),
    // Team files' live rooms over a stored revision.
    ...createRoomProtocolRequests(contract.roomProtocol)
  }
}

export type CloudAPIClient = ReturnType<typeof createCloudAPIClient>
