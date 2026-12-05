/** Stable names for the app's independent IndexedDB databases. */
export const APP_DATABASE_NAMES = {
  chats: 'onnich-chats',
  credentials: 'onnich-credentials',
  libraries: 'onnich-libraries',
  localCanvas: 'onnich-cloud-local',
  localCanvasCovers: 'onnich-cloud-local-covers',
  outbox: 'onnich-cloud-outbox',
  recovery: 'onnich-recovery',
  diagnostics: 'onnich-diagnostics',
  skills: 'onnich-skills',
  /** Written and deleted once per page, to learn whether the engine stores Blobs. */
  blobProbe: 'onnich-blob-probe'
} as const
