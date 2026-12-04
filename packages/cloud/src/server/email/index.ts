export {
  createTransactionalEmailService,
  // Forevector: the delivery header's name, for runtimes that send email.
  EMAIL_DELIVERY_ID_HEADER,
  TransactionalEmailTransportError,
  type TransactionalEmailTransportErrorKind
} from './service'
export { createInvitationOutbox } from './invitations'
export { startTransactionalEmailWorker } from './worker'
export { decryptTransactionalEmailPayload, encryptTransactionalEmailPayload } from './crypto'
export type {
  EnqueueTransactionalEmailInput,
  TransactionalEmailDeliveryOptions,
  TransactionalEmailDeliveryResult,
  TransactionalEmailEnvelope,
  TransactionalEmailSendResult,
  TransactionalEmailService,
  TransactionalEmailTransport
} from './types'
export type { TransactionalEmailWorker, TransactionalEmailWorkerOptions } from './worker'
