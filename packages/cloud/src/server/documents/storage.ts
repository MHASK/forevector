import type { CollaborationStateStore } from '#cloud/server/collaboration/relay/persistence'
import type { DocumentService } from '#cloud/server/documents/service'
import type { DocumentVersionService } from '#cloud/server/documents/versions/service'

/*
 * Forevector: a server that doesn't store team files (`[documents] team_file_storage = "off"`,
 * the default). It only coordinates: sign-in, projects, membership, and signalling. Team files live
 * on members' devices and sync peer to peer.
 *
 * What it stored before stays as it was and stays readable: listing, downloads, version history
 * and its downloads, image links, a room's saved state, Trash and deleting. Only new writes of a
 * file's content stop: creating documents, saving revisions and their images or covers,
 * publishing libraries, saving, restoring or duplicating versions, and a room's saves.
 */

/** A write of a team file's content, refused because this server doesn't store team files. */
export class TeamFileStorageOffError extends Error {
  constructor() {
    super('This server does not store team files')
    this.name = 'TeamFileStorageOffError'
  }
}

function refuse(): never {
  throw new TeamFileStorageOffError()
}

/** The document service without its content writes, which refuse; reads and deletes stay. */
export function withoutTeamFileWrites(service: DocumentService): DocumentService {
  return {
    ...service,
    create: async () => refuse(),
    createUpload: async () => refuse(),
    commitUpload: async () => refuse(),
    requestImageUploads: async () => refuse(),
    commitImageUploads: async () => refuse(),
    libraries: {
      ...service.libraries,
      createUpload: async () => refuse(),
      publish: async () => refuse()
    }
  }
}

/**
 * The version history without its writes: saving, restoring, and duplicating a version refuse;
 * listing, naming, and downloading versions stay.
 */
export function withoutVersionWrites(service: DocumentVersionService): DocumentVersionService {
  return {
    ...service,
    save: async () => refuse(),
    restore: async () => refuse(),
    duplicate: async () => refuse()
  }
}

/**
 * A room store that reads what rooms saved before and saves nothing. Tickets on such a server only
 * view (`createCollaborationTicketService`), so a room takes no edits, but nothing it holds is
 * written even if one arrived.
 */
export function readOnlyCollaborationStateStore(
  store: CollaborationStateStore
): CollaborationStateStore {
  return {
    load: (room) => store.load(room),
    append: () => Promise.resolve(),
    compact: () => Promise.resolve()
  }
}
