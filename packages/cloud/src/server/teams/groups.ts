import type {
  CreateUserGroupInput,
  UpdateUserGroupInput,
  UserGroup,
  UserGroups
} from '#cloud/contract'
import type { CloudDatabase } from '#cloud/server/db'
import { groupBy, pick } from 'es-toolkit'
import type { Kysely } from 'kysely'

import { administers } from './access'
import { recordWorkspaceEvent } from './audit'
import { TeamNotFoundError } from './errors'
import {
  advanceCollaborationEpochs,
  dateString,
  peopleOf,
  requireAdministers,
  requireWorkspace,
  requireWorkspaceMember
} from './scope'

type GroupRecord = {
  id: string
  workspaceId: string
  name: string
  description: string | null
  createdAt: Date | string
  updatedAt: Date | string
}

/**
 * Forevector: a workspace's user groups, which teams, projects, and files grant roles to as they do
 * to people. Every member sees them, to pick one when sharing; its administrators change them.
 */
export function createGroupsService(database: Kysely<CloudDatabase>) {
  async function findGroup(groupId: string): Promise<GroupRecord> {
    const group = await database
      .selectFrom('userGroup')
      .select(['id', 'workspaceId', 'name', 'description', 'createdAt', 'updatedAt'])
      .where('id', '=', groupId)
      .executeTakeFirst()
    if (!group) throw new TeamNotFoundError()
    return group
  }

  async function groupsOf(records: readonly GroupRecord[]): Promise<UserGroup[]> {
    const ids = records.map((group) => group.id)
    const memberships =
      ids.length === 0
        ? []
        : await database
            .selectFrom('userGroupMember')
            .select(['groupId', 'userId'])
            .where('groupId', 'in', ids)
            .orderBy('createdAt')
            .execute()
    const people = await peopleOf(
      database,
      memberships.map((membership) => membership.userId)
    )
    const byGroup = groupBy(memberships, (membership) => membership.groupId)
    return records.map((group) => ({
      id: group.id,
      workspaceId: group.workspaceId,
      name: group.name,
      description: group.description,
      members: (byGroup[group.id] ?? []).flatMap((membership) => {
        const person = people.get(membership.userId)
        return person ? [person] : []
      }),
      createdAt: dateString(group.createdAt),
      updatedAt: dateString(group.updatedAt)
    }))
  }

  async function one(groupId: string): Promise<UserGroup> {
    const [group] = await groupsOf([await findGroup(groupId)])
    if (!group) throw new TeamNotFoundError()
    return group
  }

  /** A group of a workspace the person administers. */
  async function requireManaged(userId: string, groupId: string): Promise<GroupRecord> {
    const group = await findGroup(groupId)
    requireAdministers(await requireWorkspace(database, userId, group.workspaceId))
    return group
  }

  return {
    async list(userId: string, workspaceId: string): Promise<UserGroups> {
      const access = await requireWorkspace(database, userId, workspaceId)
      const records = await database
        .selectFrom('userGroup')
        .select(['id', 'workspaceId', 'name', 'description', 'createdAt', 'updatedAt'])
        .where('workspaceId', '=', workspaceId)
        .orderBy('name')
        .execute()
      return { groups: await groupsOf(records), canManage: administers(access) }
    },

    async create(userId: string, workspaceId: string, input: CreateUserGroupInput) {
      requireAdministers(await requireWorkspace(database, userId, workspaceId))
      const id = crypto.randomUUID()
      await database.transaction().execute(async (transaction) => {
        await transaction
          .insertInto('userGroup')
          .values({
            id,
            workspaceId,
            name: input.name,
            description: input.description || null,
            createdBy: userId
          })
          .execute()
        await recordWorkspaceEvent(transaction, {
          workspaceId,
          actorId: userId,
          action: 'group.created',
          target: { kind: 'group', id, name: input.name },
          after: { name: input.name }
        })
      })
      return one(id)
    },

    async update(userId: string, groupId: string, input: UpdateUserGroupInput) {
      const group = await requireManaged(userId, groupId)
      const changes = {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.description !== undefined && { description: input.description || null })
      }
      const changed = (Object.keys(changes) as (keyof typeof changes)[]).filter(
        (key) => changes[key] !== group[key]
      )
      if (changed.length > 0) {
        await database.transaction().execute(async (transaction) => {
          await transaction
            .updateTable('userGroup')
            .set({ ...changes, updatedAt: new Date() })
            .where('id', '=', groupId)
            .execute()
          await recordWorkspaceEvent(transaction, {
            workspaceId: group.workspaceId,
            actorId: userId,
            action: 'group.updated',
            target: { kind: 'group', id: groupId, name: changes.name ?? group.name },
            before: pick(group, changed),
            after: pick(changes, changed)
          })
        })
      }
      return one(groupId)
    },

    /** Deletes a group and every role given to it. */
    async remove(userId: string, groupId: string): Promise<void> {
      const group = await requireManaged(userId, groupId)
      await database.transaction().execute(async (transaction) => {
        await advanceCollaborationEpochs(transaction, { groupId })
        await transaction.deleteFrom('userGroup').where('id', '=', groupId).execute()
        await recordWorkspaceEvent(transaction, {
          workspaceId: group.workspaceId,
          actorId: userId,
          action: 'group.deleted',
          target: { kind: 'group', id: groupId, name: group.name },
          before: { name: group.name }
        })
      })
    },

    async addMember(userId: string, groupId: string, memberId: string): Promise<UserGroup> {
      const group = await requireManaged(userId, groupId)
      await requireWorkspaceMember(database, group.workspaceId, memberId)
      await database.transaction().execute(async (transaction) => {
        const inserted = await transaction
          .insertInto('userGroupMember')
          .values({ groupId, userId: memberId })
          .onConflict((conflict) => conflict.columns(['groupId', 'userId']).doNothing())
          .executeTakeFirst()
        if (inserted.numInsertedOrUpdatedRows === 0n) return
        await recordWorkspaceEvent(transaction, {
          workspaceId: group.workspaceId,
          actorId: userId,
          action: 'group.member_added',
          target: { kind: 'group', id: groupId, name: group.name },
          after: { userId: memberId }
        })
      })
      return one(groupId)
    },

    async removeMember(userId: string, groupId: string, memberId: string): Promise<UserGroup> {
      const group = await requireManaged(userId, groupId)
      await database.transaction().execute(async (transaction) => {
        const removed = await transaction
          .deleteFrom('userGroupMember')
          .where('groupId', '=', groupId)
          .where('userId', '=', memberId)
          .executeTakeFirst()
        if (Number(removed.numDeletedRows) === 0) throw new TeamNotFoundError()
        await advanceCollaborationEpochs(transaction, { groupId })
        await recordWorkspaceEvent(transaction, {
          workspaceId: group.workspaceId,
          actorId: userId,
          action: 'group.member_removed',
          target: { kind: 'group', id: groupId, name: group.name },
          before: { userId: memberId }
        })
      })
      return one(groupId)
    }
  }
}

export type GroupsService = ReturnType<typeof createGroupsService>
