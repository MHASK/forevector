/** Forevector: a workspace with people in every role, for the team routes' tests. */
import { unusedAuthAdapter } from '#cloud-tests/helpers/auth'
import { contractClient } from '#cloud-tests/helpers/contract'
import { createCloudTestDatabase } from '#cloud-tests/helpers/database'
import { createMemoryObjectStore } from '#cloud-tests/helpers/objects'
import {
  CLOUD_FEATURE_KEYS,
  createCloudApp,
  createDefaultCloudPolicy,
  EntitlementOpenFeatureProvider,
  parseCloudServerConfig,
  StaticEntitlementSource,
  type CloudActor
} from '#cloud/server'

const config = parseCloudServerConfig({
  deployment: 'self-hosted',
  publicURL: 'http://localhost:8787',
  databaseURL: 'postgresql://test:test@localhost/test',
  authSecret: 'integration-test-secret-at-least-32-characters',
  s3Endpoint: 'http://localhost:9000',
  s3Region: 'us-east-1',
  s3Bucket: 'openpencil',
  s3AccessKeyId: 'openpencil',
  s3SecretAccessKey: 'openpencil-secret'
})

function person(name: string): CloudActor {
  return { userId: crypto.randomUUID(), email: `${name.toLowerCase()}@studio.example`, name }
}

/**
 * A workspace owned by an administrator, with two editors, a viewer, and someone outside it, and
 * an app whose signed-in person is whoever `as` names last.
 */
export async function studio() {
  const runtime = await createCloudTestDatabase()
  const admin = person('Admin')
  const alice = person('Alice')
  const bob = person('Bob')
  const vic = person('Vic')
  const outsider = person('Olivia')
  let actor: CloudActor = admin
  const objects = createMemoryObjectStore().store
  const app = createCloudApp({
    config,
    database: runtime.database,
    auth: unusedAuthAdapter(config),
    objects,
    // Share links need the links and guest view entitlements, tickets the collaboration one.
    policy: createDefaultCloudPolicy(
      new EntitlementOpenFeatureProvider(
        new StaticEntitlementSource({
          [CLOUD_FEATURE_KEYS.links]: true,
          [CLOUD_FEATURE_KEYS.guestView]: true,
          [CLOUD_FEATURE_KEYS.collaboration]: true
        })
      )
    ),
    resolveSession: async () => actor
  })
  const database = runtime.database
  await database
    .insertInto('user')
    .values(
      [admin, alice, bob, vic, outsider].map((someone) => ({
        id: someone.userId,
        name: someone.name,
        email: someone.email,
        emailVerified: true,
        image: null
      }))
    )
    .execute()
  const workspaceId = crypto.randomUUID()
  await database
    .insertInto('workspace')
    .values({
      id: workspaceId,
      name: 'Studio',
      slug: `studio-${workspaceId}`,
      createdBy: admin.userId,
      ownerId: admin.userId
    })
    .execute()
  await database
    .insertInto('workspaceMember')
    .values([
      { workspaceId, userId: admin.userId, role: 'admin' },
      { workspaceId, userId: alice.userId, role: 'editor' },
      { workspaceId, userId: bob.userId, role: 'editor' },
      { workspaceId, userId: vic.userId, role: 'viewer' }
    ])
    .execute()
  /** The API as `who`, until another call names someone else. */
  function as(who: CloudActor) {
    actor = who
    return contractClient(app)
  }
  async function document(
    who: CloudActor,
    name: string,
    projectId: string | null = null
  ): Promise<string> {
    const created = await as(who).documents.create({
      params: { workspaceId },
      body: { name, ...(projectId ? { projectId } : {}) }
    })
    return created.document.id
  }
  async function listed(who: CloudActor): Promise<string[]> {
    const { documents } = await as(who).documents.list({ params: { workspaceId } })
    return documents.map((entry) => entry.name).toSorted()
  }
  async function accessOf(who: CloudActor, documentId: string) {
    return (await as(who).documents.access({ params: { documentId } })).access
  }
  async function epoch(documentId: string): Promise<number> {
    const row = await database
      .selectFrom('document')
      .select('collaborationEpoch')
      .where('id', '=', documentId)
      .executeTakeFirstOrThrow()
    return row.collaborationEpoch
  }
  return {
    runtime,
    database,
    objects,
    workspaceId,
    admin,
    alice,
    bob,
    vic,
    outsider,
    as,
    document,
    listed,
    accessOf,
    epoch
  }
}

export async function within(use: (context: Awaited<ReturnType<typeof studio>>) => Promise<void>) {
  const context = await studio()
  try {
    await use(context)
  } finally {
    await context.runtime.close()
  }
}

export const FORBIDDEN = { status: 403, code: 'forbidden' }
export const NOT_FOUND = { status: 404, code: 'not_found' }
