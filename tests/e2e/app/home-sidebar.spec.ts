import { createHash } from 'node:crypto'

import { expect, test, type Page } from '@playwright/test'

import { cloudDiscoveryFixture } from '#tests/helpers/cloud/discovery'

const CLOUD = 'https://cloud.example.com'
const ACCOUNT = { id: 'user-1', name: 'Ada', email: 'ada@example.com' }
const ACME = '0c5d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e21'
const NORTHWIND = '0c5d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e22'
const TEAM = '0c5d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e23'
const PROJECT = '0c5d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e24'
const LONG_NAME = 'A very long project name that should truncate cleanly'
const PAST_ONBOARDING = [
  {
    name: 'onnich:preferences:v1',
    value: JSON.stringify({ version: 1, onboarding: { aiSetup: 'done' } })
  },
  { name: 'forevector:onboarding-edition', value: '2' }
]

/** Ada signed in to the stubbed server on Home, which opens on Acme. */
function signedInStorage(baseURL: string) {
  const serverId = createHash('sha256').update(CLOUD).digest('hex').slice(0, 32)
  return {
    cookies: [],
    origins: [
      {
        origin: new URL(baseURL).origin,
        localStorage: [
          ...PAST_ONBOARDING,
          {
            name: 'onnich:cloud-servers',
            value: JSON.stringify({
              servers: [
                {
                  id: serverId,
                  url: CLOUD,
                  kind: 'self-hosted',
                  account: ACCOUNT,
                  addedAt: '2026-10-01T00:00:00.000Z'
                }
              ],
              home: serverId
            })
          },
          {
            name: 'onnich:home-location',
            value: JSON.stringify({ kind: 'workspace', id: ACME })
          }
        ]
      }
    ]
  }
}

/**
 * The server: Ada runs Acme, whose one team holds a project with a long name, and edits in a
 * workspace with a long name and no teams.
 */
async function routeCloud(page: Page, appOrigin: string) {
  const now = new Date().toISOString()
  const workspace = (id: string, name: string, role: 'admin' | 'editor') => ({
    id,
    name,
    slug: id,
    role,
    createdAt: now,
    updatedAt: now
  })
  const admin = (id: string) => id === ACME
  const answers: [RegExp, (id: string) => unknown][] = [
    [/^GET \/\.well-known\/tomadora$/, () => cloudDiscoveryFixture(CLOUD)],
    [
      /^GET \/api\/account\/status$/,
      () => ({
        user: { userId: ACCOUNT.id, email: ACCOUNT.email, name: ACCOUNT.name },
        state: 'active'
      })
    ],
    [
      /^GET \/api\/workspaces$/,
      () => ({
        workspaces: [
          workspace(ACME, 'Acme', 'admin'),
          workspace(NORTHWIND, `Northwind ${LONG_NAME}`, 'editor')
        ]
      })
    ],
    [/^PUT \/api\/account\/locale$/, () => ({})],
    [/^GET \/api\/shared-documents$/, () => ({ documents: [] })],
    [/^GET \/api\/workspace-invitations$/, () => ({ invitations: [] })],
    [/^GET \/api\/workspaces\/([^/]+)\/(documents|trash)$/, () => ({ documents: [] })],
    [/^GET \/api\/workspaces\/([^/]+)\/starred$/, () => ({ items: [] })],
    [
      /^GET \/api\/workspaces\/([^/]+)\/teams$/,
      (id) => ({
        teams: admin(id)
          ? [
              {
                id: TEAM,
                workspaceId: ACME,
                name: 'Design',
                description: null,
                visibility: 'open',
                role: 'admin',
                canManage: true,
                canCreateProjects: true,
                canJoin: false,
                joinRequested: false,
                memberCount: 1,
                createdAt: now,
                updatedAt: now
              }
            ]
          : [],
        projects: admin(id)
          ? [
              {
                id: PROJECT,
                workspaceId: ACME,
                teamId: TEAM,
                name: LONG_NAME,
                description: null,
                role: 'admin',
                canManage: true,
                createdAt: now,
                updatedAt: now
              }
            ]
          : [],
        canCreateTeams: admin(id),
        canManageWorkspace: admin(id)
      })
    ],
    [
      /^GET \/api\/workspaces\/([^/]+)\/members$/,
      (id) => ({
        members: [
          {
            userId: ACCOUNT.id,
            name: ACCOUNT.name,
            email: ACCOUNT.email,
            image: null,
            role: admin(id) ? 'admin' : 'editor',
            joinedAt: now
          }
        ],
        invitations: []
      })
    ],
    [/^GET \/api\/workspaces\/([^/]+)\/groups$/, (id) => ({ groups: [], canManage: admin(id) })],
    [
      /^GET \/api\/workspaces\/([^/]+)\/sign-in$/,
      () => ({ domains: [], domainJoinRole: 'editor', providers: ['google'] })
    ],
    [/^GET \/api\/workspaces\/([^/]+)\/invite-links$/, () => ({ links: [] })],
    [/^GET \/api\/workspaces\/([^/]+)\/audit$/, () => ({ events: [], nextBefore: null })]
  ]
  const headers = {
    'Access-Control-Allow-Origin': appOrigin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS'
  }
  await page.route(`${CLOUD}/**`, async (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    const key = `${request.method()} ${new URL(request.url()).pathname}`
    for (const [pattern, answer] of answers) {
      const match = pattern.exec(key)
      if (match) return route.fulfill({ status: 200, headers, json: answer(match[1] ?? '') })
    }
    return route.fulfill({ status: 404, headers, json: { error: { code: 'not_found' } } })
  })
}

const sidebarOf = (page: Page) => page.getByRole('navigation', { name: 'Locations' })

async function chooseInSwitcher(page: Page, name: string | RegExp) {
  await page.getByTestId('home-switcher').click()
  await page.getByRole('menuitemradio', { name }).click()
}

/** Whether the sidebar is wider inside than it shows, so it would scroll sideways. */
const scrollsSideways = (page: Page) =>
  sidebarOf(page).evaluate((sidebar) => sidebar.scrollWidth > sidebar.clientWidth)

/**
 * A dev server just started builds the app on its first visit, which can take longer than a test
 * may; one visit before the tests lets each of them start from a built app.
 */
test.beforeAll(async ({ browser }, testInfo) => {
  testInfo.setTimeout(60_000)
  const { baseURL, storageState } = testInfo.project.use
  const context = await browser.newContext({ baseURL, storageState })
  try {
    const page = await context.newPage()
    await page.goto('/')
    await expect(page.getByTestId('home-switcher')).toBeVisible({ timeout: 50_000 })
  } finally {
    await context.close()
  }
})

test.describe('Home’s sidebar, signed in', () => {
  test.use({
    storageState: async ({ baseURL }, use) => {
      if (!baseURL) throw new Error('Browser test baseURL is required')
      await use(signedInStorage(baseURL))
    }
  })

  test.beforeEach(async ({ page, baseURL }) => {
    if (!baseURL) throw new Error('Browser test baseURL is required')
    await routeCloud(page, new URL(baseURL).origin)
    await page.goto('/')
    await expect(page.getByTestId('home-switcher')).toContainText('Acme')
  })

  test('the switcher lists the workspaces and this device, and the sidebar shows the chosen one’s places and teams', async ({
    page
  }) => {
    const sidebar = sidebarOf(page)
    await expect(sidebar.getByRole('button', { name: 'All projects' })).toBeVisible()
    await expect(sidebar.getByRole('button', { name: 'Design', exact: true })).toBeVisible()

    await page.getByTestId('home-switcher').click()
    await expect(page.getByRole('menuitemradio')).toHaveText([
      'Acme',
      `Northwind ${LONG_NAME}`,
      'This device'
    ])
    await expect(page.getByRole('menuitemradio', { name: 'Acme' })).toHaveAttribute(
      'aria-checked',
      'true'
    )
    await page.getByRole('menuitemradio', { name: /^Northwind/ }).click()

    await expect(page.getByTestId('home-switcher')).toContainText('Northwind')
    await expect(sidebar.getByRole('button', { name: 'All projects' })).toBeVisible()
    await expect(sidebar.getByRole('button', { name: 'Design', exact: true })).toHaveCount(0)

    await chooseInSwitcher(page, 'This device')
    await expect(page.getByTestId('home-switcher')).toContainText('This device')
    await expect(sidebar.getByRole('button', { name: 'Drafts' })).toBeVisible()
    await expect(sidebar.getByRole('button', { name: 'Resources' })).toBeVisible()
    await expect(sidebar.getByRole('button', { name: 'All projects' })).toHaveCount(0)
    await expect(sidebar.getByRole('button', { name: 'Trash' })).toHaveCount(0)
    await expect(sidebar.getByText('Teams', { exact: true })).toHaveCount(0)

    // The pick holds while Home shows another place.
    await sidebar.getByRole('button', { name: 'Home' }).click()
    await expect(page.getByTestId('home-switcher')).toContainText('This device')
  })

  test('offers no storage card, and never scrolls sideways with long names', async ({ page }) => {
    const sidebar = sidebarOf(page)
    await expect(sidebar.getByRole('button', { name: LONG_NAME, exact: true })).toBeVisible()
    await expect(sidebar.getByRole('button', { name: /storage|bucket/i })).toHaveCount(0)
    expect(await scrollsSideways(page)).toBe(false)

    await chooseInSwitcher(page, /^Northwind/)
    await expect(page.getByTestId('home-switcher')).toContainText('Northwind')
    expect(await scrollsSideways(page)).toBe(false)
  })

  test('keeps storage out of the workspace’s settings, which only its administrators open', async ({
    page
  }) => {
    await page.getByTestId('home-switcher').click()
    await page.getByRole('menuitem', { name: 'Workspace settings' }).click()
    const settingsWindow = page.getByTestId('workspace-window')
    await expect(settingsWindow.getByRole('tab', { name: 'Audit log' })).toBeVisible()
    await expect(settingsWindow.getByRole('tab', { name: 'Storage' })).toHaveCount(0)
    await expect(page.getByTestId('settings-storage-panel')).toHaveCount(0)
    await settingsWindow.getByTestId('workspace-window-back').click()
    await expect(settingsWindow).toHaveCount(0)

    await chooseInSwitcher(page, /^Northwind/)
    await page.getByTestId('home-switcher').click()
    await expect(page.getByRole('menuitem', { name: 'Workspace settings' })).toHaveCount(0)
    await page.getByRole('menuitem', { name: 'Members' }).click()
    await expect(settingsWindow.getByRole('tab', { name: 'General' })).toBeVisible()
    await expect(settingsWindow.getByRole('tab', { name: 'Storage' })).toHaveCount(0)
  })
})

test('Home’s sidebar shows this device alone while signed out', async ({ page }) => {
  await page.goto('/')
  const sidebar = sidebarOf(page)
  await expect(page.getByTestId('home-switcher')).toContainText('This device')
  await expect(sidebar.getByRole('button', { name: 'Resources' })).toBeVisible()
  await expect(sidebar.getByRole('button', { name: /storage|bucket/i })).toHaveCount(0)
  await page.getByTestId('home-switcher').click()
  await expect(page.getByRole('menuitemradio')).toHaveText(['This device'])
  expect(await scrollsSideways(page)).toBe(false)
})
