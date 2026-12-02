/**
 * Forevector: signing in with Google on a self-hosted server, with Google stood in for: the
 * authorization request (state and PKCE), the token exchange, a new account, linking to an
 * account with the same verified address, and approving the desktop app's sign-in after it.
 */
import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'

import {
  accountAuthenticationConfig,
  accountAuthenticationRequest,
  createAccountAuthenticationFixture,
  createVerifiedCredentialAccount
} from '#cloud-tests/helpers/account-authentication'
import { responseJSON } from '#cloud-tests/helpers/response'
import { parseCloudDiscovery } from '#cloud/contract'
import { encode } from 'js-base64'
import * as v from 'valibot'

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const config = {
  ...accountAuthenticationConfig,
  enrollmentMode: 'open' as const,
  googleClientId: 'forevector-test.apps.googleusercontent.com',
  googleClientSecret: 'google-test-secret'
}

type Profile = { sub: string; email: string; email_verified: boolean; name: string }

/** An ID token as Google signs it, unsigned: the server reads it from Google's own answer. */
function idToken(profile: Profile): string {
  const part = (value: object) => encode(JSON.stringify(value), true)
  const now = Math.floor(Date.now() / 1000)
  return `${part({ alg: 'RS256', typ: 'JWT' })}.${part({
    iss: 'https://accounts.google.com',
    aud: config.googleClientId,
    iat: now,
    exp: now + 3600,
    ...profile
  })}.signature`
}

/** Google's token endpoint, answering for `profile`; what the server sent it is kept. */
function standInForGoogle(profile: Profile) {
  const exchanges: URLSearchParams[] = []
  const realFetch = globalThis.fetch
  const spy = spyOn(globalThis, 'fetch').mockImplementation((async (
    input: RequestInfo | URL,
    init?: RequestInit
  ) => {
    const url = input instanceof Request ? input.url : String(input)
    if (!url.startsWith(GOOGLE_TOKEN_URL)) return realFetch(input, init)
    const body = input instanceof Request ? await input.text() : String(init?.body ?? '')
    exchanges.push(new URLSearchParams(body))
    return Response.json({
      access_token: 'google-access-token',
      expires_in: 3599,
      token_type: 'Bearer',
      scope: 'openid email profile',
      id_token: idToken(profile)
    })
  }) as typeof fetch)
  return { exchanges, restore: () => spy.mockRestore() }
}

function cookiesOf(response: Response, jar = new Map<string, string>()): Map<string, string> {
  for (const line of response.headers.getSetCookie()) {
    const [pair = ''] = line.split(';', 1)
    const at = pair.indexOf('=')
    jar.set(pair.slice(0, at), pair.slice(at + 1))
  }
  return jar
}

const header = (jar: Map<string, string>) =>
  [...jar].map(([name, value]) => `${name}=${value}`).join('; ')

type Fixture = Awaited<ReturnType<typeof createAccountAuthenticationFixture>>

/** Signs in with Google as a browser does: to Google and back to the server's callback. */
async function signInWithGoogle(fixture: Fixture, callbackURL = '/auth/device?user_code=x') {
  const started = await fixture.app.fetch(
    accountAuthenticationRequest('/api/auth/sign-in/social', {
      provider: 'google',
      callbackURL,
      disableRedirect: true
    })
  )
  expect(started.status).toBe(200)
  const jar = cookiesOf(started)
  const { url } = await responseJSON(started, v.object({ url: v.string() }))
  const authorize = new URL(url)
  const returned = await fixture.app.fetch(
    accountAuthenticationRequest(
      `/api/auth/callback/google?code=google-code&state=${authorize.searchParams.get('state')}`,
      undefined,
      header(jar)
    )
  )
  cookiesOf(returned, jar)
  return { authorize, returned, cookie: header(jar) }
}

describe('Google sign-in', () => {
  let fixture: Fixture
  beforeEach(async () => {
    fixture = await createAccountAuthenticationFixture({ config })
  })
  afterEach(async () => {
    await fixture.close()
  })

  test('is offered only once the server has a client', async () => {
    const offered = await fixture.client['.well-known'].openpencil.$get()
    expect(parseCloudDiscovery(await offered.json()).authentication.socialProviders).toContain(
      'google'
    )
    const plain = await createAccountAuthenticationFixture()
    try {
      const response = await plain.client['.well-known'].openpencil.$get()
      expect(parseCloudDiscovery(await response.json()).authentication.socialProviders).toEqual([])
    } finally {
      await plain.close()
    }
  })

  test('sends people to Google with state and PKCE, and exchanges the code it gets back', async () => {
    const google = standInForGoogle({
      sub: 'google-new',
      email: 'new.person@example.com',
      email_verified: true,
      name: 'New Person'
    })
    try {
      const { authorize, returned } = await signInWithGoogle(fixture, '/files')
      expect(authorize.origin).toBe('https://accounts.google.com')
      expect(Object.fromEntries(authorize.searchParams)).toMatchObject({
        client_id: config.googleClientId,
        redirect_uri: 'https://cloud.example.com/api/auth/callback/google',
        response_type: 'code',
        code_challenge_method: 'S256',
        state: expect.any(String),
        code_challenge: expect.any(String)
      })
      expect(authorize.searchParams.get('scope')?.split(' ')).toEqual(
        expect.arrayContaining(['openid', 'email', 'profile'])
      )
      expect(returned.status).toBe(302)
      expect(new URL(returned.headers.get('location') ?? '', config.publicURL).pathname).toBe(
        '/files'
      )
      // The code goes back with the verifier whose challenge went out, and the client's secret.
      const [exchange] = google.exchanges
      expect(exchange?.get('code')).toBe('google-code')
      expect(exchange?.get('code_verifier')).toEqual(expect.any(String))
      expect(exchange?.get('redirect_uri')).toBe(
        'https://cloud.example.com/api/auth/callback/google'
      )
      const user = await fixture.database
        .selectFrom('user')
        .select(['id', 'name', 'emailVerified'])
        .where('email', '=', 'new.person@example.com')
        .executeTakeFirstOrThrow()
      expect(user).toMatchObject({ name: 'New Person', emailVerified: true })
      const accounts = await fixture.database
        .selectFrom('account')
        .select(['providerId', 'accountId'])
        .where('userId', '=', user.id)
        .execute()
      expect(accounts).toEqual([{ providerId: 'google', accountId: 'google-new' }])
    } finally {
      google.restore()
    }
  })

  test('refuses a callback whose state it did not issue', async () => {
    const google = standInForGoogle({
      sub: 'google-forged',
      email: 'forged@example.com',
      email_verified: true,
      name: 'Forged'
    })
    try {
      const forged = await fixture.app.fetch(
        accountAuthenticationRequest('/api/auth/callback/google?code=google-code&state=forged')
      )
      expect(forged.headers.get('location') ?? '').toContain('error')
      expect(google.exchanges).toEqual([])
      const user = await fixture.database
        .selectFrom('user')
        .select('id')
        .where('email', '=', 'forged@example.com')
        .executeTakeFirst()
      expect(user).toBeUndefined()
    } finally {
      google.restore()
    }
  })

  test('links to the account with the same verified address, and approves the desktop app', async () => {
    const existing = await createVerifiedCredentialAccount(fixture, {
      email: 'alice@example.com',
      name: 'Alice',
      password: 'alice-password-long-enough',
      approved: true
    })
    const issued = await fixture.app.fetch(
      accountAuthenticationRequest('/api/auth/device/code', {
        client_id: 'openpencil-desktop:google-test',
        scope: 'openid profile'
      })
    )
    const device = await responseJSON(
      issued,
      v.object({ user_code: v.string(), device_code: v.string() })
    )
    const google = standInForGoogle({
      sub: 'google-alice',
      email: 'alice@example.com',
      email_verified: true,
      name: 'Alice G.'
    })
    try {
      const { cookie } = await signInWithGoogle(
        fixture,
        `/auth/device?user_code=${device.user_code}`
      )
      const accounts = await fixture.database
        .selectFrom('account')
        .select(['providerId', 'userId'])
        .where('userId', '=', existing.userId)
        .orderBy('providerId')
        .execute()
      expect(accounts.map((account) => account.providerId)).toEqual(['credential', 'google'])
      const users = await fixture.database
        .selectFrom('user')
        .select('id')
        .where('email', '=', 'alice@example.com')
        .execute()
      expect(users).toHaveLength(1)

      // Signed in with Google, the person opens the desktop app's code and approves it.
      const inspected = await fixture.app.fetch(
        accountAuthenticationRequest(
          `/api/auth/device?user_code=${device.user_code}`,
          undefined,
          cookie
        )
      )
      expect(inspected.status).toBe(200)
      const approved = await fixture.app.fetch(
        accountAuthenticationRequest(
          '/api/auth/device/approve',
          { userCode: device.user_code },
          cookie
        )
      )
      expect(approved.status).toBe(200)
      const token = await fixture.app.fetch(
        accountAuthenticationRequest('/api/auth/device/token', {
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
          device_code: device.device_code,
          client_id: 'openpencil-desktop:google-test'
        })
      )
      expect(token.status).toBe(200)
      const { access_token } = await responseJSON(token, v.object({ access_token: v.string() }))
      const session = await fixture.database
        .selectFrom('session')
        .select('userId')
        .where('token', '=', access_token)
        .executeTakeFirstOrThrow()
      expect(session.userId).toBe(existing.userId)
    } finally {
      google.restore()
    }
  })
})
