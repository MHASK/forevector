import { renderTransactionalEmail } from '#cloud/email'
import { EMAIL_DELIVERY_ID_HEADER, type TransactionalEmailTransport } from '#cloud/server/email'
import type { DocumentInvitationMessage, InvitationDelivery } from '#cloud/server/invitations'
import nodemailer, { type Transporter } from 'nodemailer'
import type Mail from 'nodemailer/lib/mailer/index.js'

export type NodemailerTransporter = {
  sendMail(mail: Mail.Options): Promise<unknown>
}

export type NodemailerTransactionalEmailTransportOptions = {
  transporter: NodemailerTransporter
  /** The server's address, whose host names messages when their sender's address has no domain. */
  siteURL?: string
}

/**
 * Forevector: the domain a message's ID ends in, the sender's own as in `Name <cloud@example.com>`,
 * else the server's host, where upstream used a domain of its own.
 */
function messageIdDomain(from: string, siteURL?: string): string {
  const address = /<([^<>]*)>\s*$/.exec(from)?.[1] ?? from
  const domain = address.slice(address.lastIndexOf('@') + 1).trim()
  if (address.includes('@') && /^[a-z0-9.-]+$/i.test(domain)) return domain.toLowerCase()
  return siteURL ? new URL(siteURL).hostname : 'localhost'
}

export function createNodemailerTransactionalEmailTransport(
  options: NodemailerTransactionalEmailTransportOptions
): TransactionalEmailTransport {
  return {
    id: 'smtp',
    async send(message) {
      const result = (await options.transporter.sendMail({
        from: message.from,
        replyTo: message.replyTo,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        headers: message.headers,
        messageId: `<${message.deliveryId}@${messageIdDomain(message.from, options.siteURL)}>`
      })) as { messageId?: unknown }
      if (typeof result.messageId !== 'string') {
        throw new TypeError('SMTP transport returned no message ID')
      }
      return {
        transportMessageId: result.messageId,
        acceptedAt: new Date().toISOString()
      }
    }
  }
}

export type SMTPTransactionalEmailTransportOptions = {
  host: string
  port: number
  secure: boolean
  user?: string
  password?: string
  /** The server's address, for message IDs (`messageIdDomain`). */
  siteURL?: string
}

function createSMTPTransporter(options: SMTPTransactionalEmailTransportOptions): Transporter {
  return nodemailer.createTransport({
    host: options.host,
    port: options.port,
    secure: options.secure,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
    auth:
      options.user && options.password ? { user: options.user, pass: options.password } : undefined
  })
}

export function createSMTPTransactionalEmailTransport(
  options: SMTPTransactionalEmailTransportOptions
): TransactionalEmailTransport {
  return createNodemailerTransactionalEmailTransport({
    transporter: createSMTPTransporter(options),
    siteURL: options.siteURL
  })
}

export type NodemailerInvitationDeliveryOptions = NodemailerTransactionalEmailTransportOptions & {
  from: string
}

export function createNodemailerInvitationDelivery(
  options: NodemailerInvitationDeliveryOptions
): InvitationDelivery {
  const transport = createNodemailerTransactionalEmailTransport(options)
  return {
    async sendDocumentInvitation(message: DocumentInvitationMessage): Promise<void> {
      const rendered = await renderTransactionalEmail(
        {
          kind: 'document-invitation',
          payload: {
            inviterName: message.inviterName,
            documentName: message.documentName,
            permission: message.permission,
            expiresAt: message.expiresAt,
            acceptanceURL: message.acceptanceURL
          }
        },
        message.locale,
        // Forevector: the invitation names the server it comes from, which its link opens.
        new URL(message.acceptanceURL).origin
      )
      await transport.send({
        deliveryId: message.deliveryId,
        from: options.from,
        to: message.recipientEmail,
        ...rendered,
        headers: { [EMAIL_DELIVERY_ID_HEADER]: message.deliveryId }
      })
    }
  }
}

export type SMTPInvitationDeliveryOptions = SMTPTransactionalEmailTransportOptions & {
  from: string
}

export function createSMTPInvitationDelivery(
  options: SMTPInvitationDeliveryOptions
): InvitationDelivery {
  return createNodemailerInvitationDelivery({
    transporter: createSMTPTransporter(options),
    from: options.from
  })
}
