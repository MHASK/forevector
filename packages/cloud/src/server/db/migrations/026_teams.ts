import { sql, type Kysely } from 'kysely'

import { addChecks, addIndexes, dropTables, now, PERMISSIONS, required, ROLES } from './schema'

/**
 * Forevector: a workspace's teams and their projects, groups of its members, and the roles each
 * gives over the files in them. A document gains the project it is filed under; every document
 * there is already stays in none, one of its workspace's drafts, so nothing anyone reaches
 * changes. A library gains whether it reaches the whole workspace or its team alone: every
 * library published so far reached the whole workspace, so each keeps doing so.
 */
const TABLES = [
  'team',
  'team_member',
  'team_join_request',
  'user_group',
  'user_group_member',
  'team_group',
  'project',
  'project_member',
  'project_group',
  'document_group_grant'
]

const VISIBILITIES = ['open', 'closed', 'secret']

async function createTeams(database: Kysely<unknown>): Promise<void> {
  await database.schema
    .createTable('team')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('workspace_id', 'uuid', (column) =>
      column.notNull().references('workspace.id').onDelete('cascade')
    )
    .addColumn('name', 'text', required)
    .addColumn('description', 'text')
    .addColumn('visibility', 'text', (column) => column.notNull().defaultTo('open'))
    .addColumn('created_by', 'text', required)
    .addColumn('created_at', 'timestamptz', now)
    .addColumn('updated_at', 'timestamptz', now)
    .execute()
  await database.schema
    .createTable('team_member')
    .addColumn('team_id', 'uuid', (column) =>
      column.notNull().references('team.id').onDelete('cascade')
    )
    .addColumn('user_id', 'text', required)
    .addColumn('role', 'text', required)
    .addColumn('created_at', 'timestamptz', now)
    .addPrimaryKeyConstraint('team_member_pkey', ['team_id', 'user_id'])
    .execute()
  // Someone who asked to join a closed team, until its admins answer.
  await database.schema
    .createTable('team_join_request')
    .addColumn('team_id', 'uuid', (column) =>
      column.notNull().references('team.id').onDelete('cascade')
    )
    .addColumn('user_id', 'text', required)
    .addColumn('created_at', 'timestamptz', now)
    .addPrimaryKeyConstraint('team_join_request_pkey', ['team_id', 'user_id'])
    .execute()
}

async function createGroups(database: Kysely<unknown>): Promise<void> {
  await database.schema
    .createTable('user_group')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('workspace_id', 'uuid', (column) =>
      column.notNull().references('workspace.id').onDelete('cascade')
    )
    .addColumn('name', 'text', required)
    .addColumn('description', 'text')
    .addColumn('created_by', 'text', required)
    .addColumn('created_at', 'timestamptz', now)
    .addColumn('updated_at', 'timestamptz', now)
    .execute()
  await database.schema
    .createTable('user_group_member')
    .addColumn('group_id', 'uuid', (column) =>
      column.notNull().references('user_group.id').onDelete('cascade')
    )
    .addColumn('user_id', 'text', required)
    .addColumn('created_at', 'timestamptz', now)
    .addPrimaryKeyConstraint('user_group_member_pkey', ['group_id', 'user_id'])
    .execute()
  await database.schema
    .createTable('team_group')
    .addColumn('team_id', 'uuid', (column) =>
      column.notNull().references('team.id').onDelete('cascade')
    )
    .addColumn('group_id', 'uuid', (column) =>
      column.notNull().references('user_group.id').onDelete('cascade')
    )
    .addColumn('role', 'text', required)
    .addColumn('created_at', 'timestamptz', now)
    .addPrimaryKeyConstraint('team_group_pkey', ['team_id', 'group_id'])
    .execute()
}

async function createProjects(database: Kysely<unknown>): Promise<void> {
  await database.schema
    .createTable('project')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('workspace_id', 'uuid', (column) =>
      column.notNull().references('workspace.id').onDelete('cascade')
    )
    .addColumn('team_id', 'uuid', (column) =>
      column.notNull().references('team.id').onDelete('cascade')
    )
    .addColumn('name', 'text', required)
    .addColumn('description', 'text')
    .addColumn('created_by', 'text', required)
    .addColumn('created_at', 'timestamptz', now)
    .addColumn('updated_at', 'timestamptz', now)
    .execute()
  // A role over one project that differs from what the team gives, for a person or a group.
  await database.schema
    .createTable('project_member')
    .addColumn('project_id', 'uuid', (column) =>
      column.notNull().references('project.id').onDelete('cascade')
    )
    .addColumn('user_id', 'text', required)
    .addColumn('role', 'text', required)
    .addColumn('created_at', 'timestamptz', now)
    .addPrimaryKeyConstraint('project_member_pkey', ['project_id', 'user_id'])
    .execute()
  await database.schema
    .createTable('project_group')
    .addColumn('project_id', 'uuid', (column) =>
      column.notNull().references('project.id').onDelete('cascade')
    )
    .addColumn('group_id', 'uuid', (column) =>
      column.notNull().references('user_group.id').onDelete('cascade')
    )
    .addColumn('role', 'text', required)
    .addColumn('created_at', 'timestamptz', now)
    .addPrimaryKeyConstraint('project_group_pkey', ['project_id', 'group_id'])
    .execute()
  await database.schema
    .createTable('document_group_grant')
    .addColumn('document_id', 'uuid', (column) =>
      column.notNull().references('document.id').onDelete('cascade')
    )
    .addColumn('group_id', 'uuid', (column) =>
      column.notNull().references('user_group.id').onDelete('cascade')
    )
    .addColumn('permission', 'text', required)
    .addColumn('created_by', 'text', required)
    .addColumn('created_at', 'timestamptz', now)
    .addPrimaryKeyConstraint('document_group_grant_pkey', ['document_id', 'group_id'])
    .execute()
}

export async function up(database: Kysely<unknown>): Promise<void> {
  await createTeams(database)
  await createGroups(database)
  await createProjects(database)
  // A project going leaves its files among the drafts; the service refuses that while it has any.
  await database.schema
    .alterTable('document')
    .addColumn('project_id', 'uuid', (column) =>
      column.references('project.id').onDelete('set null')
    )
    .addColumn('library_workspace_wide', 'boolean', (column) => column.notNull().defaultTo(false))
    .execute()
  // Every library published before teams reached the whole workspace, and keeps doing so.
  await sql`update document set library_workspace_wide = true where exists (
    select 1 from document_version
    where document_version.document_id = document.id
      and document_version.library_object_id is not null
  )`.execute(database)
  await addChecks(database, [
    ['team', 'visibility', VISIBILITIES],
    ['team_member', 'role', ROLES],
    ['team_group', 'role', ROLES],
    ['project_member', 'role', ROLES],
    ['project_group', 'role', ROLES],
    ['document_group_grant', 'permission', PERMISSIONS]
  ])
  await addIndexes(database, [
    ['team', ['workspace_id']],
    ['team_member', ['user_id']],
    ['user_group', ['workspace_id']],
    ['user_group_member', ['user_id']],
    ['team_group', ['group_id']],
    ['project', ['team_id']],
    ['project', ['workspace_id']],
    ['project_member', ['user_id']],
    ['project_group', ['group_id']],
    ['document_group_grant', ['group_id']],
    ['document', ['project_id']]
  ])
}

export async function down(database: Kysely<unknown>): Promise<void> {
  await database.schema.dropIndex('document_project_id_idx').ifExists().execute()
  await database.schema
    .alterTable('document')
    .dropColumn('library_workspace_wide')
    .dropColumn('project_id')
    .execute()
  await dropTables(database, TABLES)
}
