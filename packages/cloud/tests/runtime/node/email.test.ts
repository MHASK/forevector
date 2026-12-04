import { describe, expect, test } from 'bun:test'

import { renderTransactionalEmail } from '#cloud/email'
import { createNodemailerTransactionalEmailTransport } from '#cloud/runtime/node'

const payload = {
  inviterName: 'Alice',
  documentName: 'Homepage',
  permission: 'edit' as const,
  expiresAt: '2026-01-08T00:00:00.000Z',
  acceptanceURL: 'https://cloud.example.com/invitations/invitation-id#secret-token'
}

describe('transactional email delivery', () => {
  test('renders matching HTML and plain-text invitations', async () => {
    const rendered = await renderTransactionalEmail({ kind: 'document-invitation', payload }, 'en')
    expect(rendered.subject).toBe('Alice invited you to edit “Homepage”')
    expect(rendered.html).toContain('You’re invited to a document')
    expect(rendered.html).toContain(payload.acceptanceURL.replaceAll('&', '&amp;'))
    expect(rendered.text).toContain(payload.acceptanceURL)
  })

  test('sends rendered messages through injected Nodemailer transports', async () => {
    const sent: unknown[] = []
    const transport = createNodemailerTransactionalEmailTransport({
      transporter: {
        async sendMail(mail) {
          sent.push(mail)
          return { messageId: 'message-id' }
        }
      }
    })
    expect(
      await transport.send({
        deliveryId: 'delivery-id',
        // Forevector: Tomadora's names.
        from: 'Tomadora <cloud@example.com>',
        replyTo: 'hello@example.com',
        to: 'recipient@example.com',
        subject: 'Invitation',
        html: '<p>Invitation</p>',
        text: 'Invitation',
        headers: { 'X-Tomadora-Delivery-ID': 'delivery-id' }
      })
    ).toMatchObject({ transportMessageId: 'message-id' })
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      from: 'Tomadora <cloud@example.com>',
      replyTo: 'hello@example.com',
      to: 'recipient@example.com',
      headers: { 'X-Tomadora-Delivery-ID': 'delivery-id' }
    })
  })

  test('names each message by its delivery, at the sender’s domain or else the server’s host', async () => {
    const messageIds: unknown[] = []
    const transport = createNodemailerTransactionalEmailTransport({
      siteURL: 'https://design.example.org/team',
      transporter: {
        async sendMail(mail) {
          messageIds.push(mail.messageId)
          return { messageId: 'message-id' }
        }
      }
    })
    const envelope = {
      deliveryId: 'delivery-id',
      to: 'recipient@example.com',
      subject: 'Invitation',
      html: '<p>Invitation</p>',
      text: 'Invitation',
      headers: {}
    }
    for (const from of ['Tomadora <cloud@Mail.Example.com>', 'cloud@mail.example.com', '']) {
      await transport.send({ ...envelope, from })
    }
    expect(messageIds).toEqual([
      '<delivery-id@mail.example.com>',
      '<delivery-id@mail.example.com>',
      '<delivery-id@design.example.org>'
    ])
  })
})
