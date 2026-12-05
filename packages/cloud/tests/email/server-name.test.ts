/** Each team runs its own server, so every email names the one it comes from. */
import { describe, expect, test } from 'bun:test'

import { EMAIL_LOCALES, EMAIL_SAMPLES, renderTransactionalEmail } from '#cloud/email'

const SERVER = 'https://design.example.com'
/** The official site, which an email from a team's server never links to instead of the server. */
const OFFICIAL_SITE = 'onnich.com'

describe('emails from a team server', () => {
  test.each(EMAIL_LOCALES.map((locale) => [locale] as const))(
    'in %s name the server and never link to the official site',
    async (locale) => {
      for (const content of EMAIL_SAMPLES) {
        const rendered = await renderTransactionalEmail(content, locale, SERVER)
        for (const part of [rendered.subject, rendered.html, rendered.text]) {
          expect(part).not.toContain(OFFICIAL_SITE)
          expect(part).not.toContain('Onnich Cloud')
        }
        // The footer links to the server, and the logo comes from it.
        expect(rendered.html).toContain(`href="${SERVER}"`)
        expect(rendered.html).toContain(`${SERVER}/brand/app-icon-1024.png`)
      }
    }
  )

  test('an invitation says which server it is on', async () => {
    const invitation = EMAIL_SAMPLES.find((content) => content.kind === 'document-invitation')
    if (!invitation) throw new Error('No invitation sample')
    const rendered = await renderTransactionalEmail(invitation, 'en', 'http://localhost:8787')
    expect(rendered.text).toContain('on localhost:8787')
  })

  test('without a server, nothing links to the official site', async () => {
    for (const content of EMAIL_SAMPLES) {
      const rendered = await renderTransactionalEmail(content, 'en')
      expect(rendered.html).not.toContain(OFFICIAL_SITE)
    }
  })
})
