import type { ColumnType, Generated } from 'kysely'

import type { TimestampColumn } from './tables'

/**
 * The room protocols a member's editors opened a workspace's files with, and when last;
 * see migration 033.
 */
export interface WorkspaceRoomClientTable {
  workspaceId: string
  userId: string
  roomProtocol: number
  lastSeenAt: TimestampColumn
}

/** Forevector's room protocol tables, which `CloudDatabase` takes in beside Cloud's own. */
export interface RoomProtocolTables {
  workspaceRoomClient: WorkspaceRoomClientTable
}

/**
 * The columns room protocols add to Cloud's own tables, merged into their interfaces
 * here so `tables.ts` stays as upstream has it.
 */
declare module './tables' {
  interface DocumentTable {
    /** The room protocol the file's live room uses; see migration 033. */
    roomProtocol: Generated<number>
  }
  interface WorkspaceTable {
    /** When an administrator let its files move to room protocol 2; see migration 033. */
    roomProtocolReadyAt: ColumnType<
      Date | null,
      Date | string | null | undefined,
      Date | string | null
    >
  }
}
