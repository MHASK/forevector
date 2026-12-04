/**
 * The custom editor for Tomadora's documents (`.fig`, `.jam`, `.deck`): VS Code owns the file,
 * the web app inside the editor's page edits it. The app saying its edits are unsaved makes the
 * editor dirty; saving, Save As, revert and backups ask the app for the document's file through
 * the page. A save the app starts itself, from its menu, a key or autosave, goes through the
 * editor's own save, so the editor is no longer dirty afterwards.
 *
 * Everything the editor does at run time comes in as `HostDeps`, so this logic runs in tests
 * without VS Code; `extension.ts` wires the real API.
 */
import type * as vscode from 'vscode'

import { errorMessage } from '@open-pencil/std/errors'

import type { AppURL } from '../app-url'
import { readViewMessage, type HeardViewMessage, type HostMessage } from '../messages'
import { Emitter, PendingRequests } from './requests'

// oxlint-disable-next-line @open-pencil/structure/no-mixed-case-acronym-identifiers -- VS Code's own name.
type URI = vscode.Uri

/** How long the app may take to hand over a document's file. */
export const EXPORT_TIMEOUT_MS = 120_000

export interface HostStrings {
  /** A save or backup asked of an editor whose page is closed. */
  editorClosed: string
  /** The app did not answer in time. */
  noAnswer: string
  /** The app could not open the document, with its reason. */
  openFailed: (reason: string) => string
  /** The editor's own save did not keep what the app saved. */
  notSaved: string
}

export interface HostDeps {
  readFile(uri: URI): PromiseLike<Uint8Array>
  writeFile(uri: URI, bytes: Uint8Array): PromiseLike<void>
  deleteFile(uri: URI): PromiseLike<void>
  parseURI(value: string): URI
  /** Saves the editor showing `uri` as its Save would; undefined when it did not. */
  saveEditor(uri: URI): PromiseLike<URI | undefined>
  /** The app's address, read from the settings each time a page is made. */
  appURL(): AppURL
  /** The folder the page's script is served from. */
  scriptRoot: URI
  /** The page's HTML for this webview and address. */
  page(webview: vscode.Webview, app: AppURL): string
  /** Says the address setting needs attention, offering to open it. */
  warnAppURL(app: Extract<AppURL, { ok: false }>): void
  /** Says the app could not open a document. */
  showError(message: string): void
  strings: HostStrings
  exportTimeoutMs?: number
}

/** A document's name as the app shows it: its file name. */
export function fileName(uri: URI): string {
  return uri.path.slice(uri.path.lastIndexOf('/') + 1) || 'Untitled.fig'
}

/** One open editor: a document's page, and the requests waiting on it. */
class EditorSession {
  /** Whether the app in the page answered, so the document is open there. */
  connected = false
  private readonly exports: PendingRequests<Uint8Array>

  constructor(
    readonly panel: vscode.WebviewPanel,
    timeoutMs: number,
    noAnswer: string
  ) {
    this.exports = new PendingRequests(timeoutMs, noAnswer)
  }

  post(message: HostMessage): void {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- VS Code's webview API takes no origin.
    void this.panel.webview.postMessage(message)
  }

  /** The open document's file, from the app. */
  exportFile(): Promise<Uint8Array> {
    const { id, answer } = this.exports.create()
    this.post({ type: 'export', id })
    return answer
  }

  exported(message: Extract<HeardViewMessage, { id: number }>): void {
    if (message.type === 'exported') this.exports.resolve(message.id, message.bytes)
    else if (message.type === 'export-failed') {
      this.exports.reject(message.id, new Error(message.message))
    }
  }

  dispose(reason: string): void {
    this.connected = false
    this.exports.rejectAll(new Error(reason))
  }
}

/** A document open in the editor: its file, and the editor showing it. */
export class TomadoraDocument implements vscode.CustomDocument {
  /** @internal */
  session: EditorSession | null = null
  /** What the app handed over for a save it started, which the editor's save then writes. */
  pendingSave: Uint8Array | null = null
  /** The bytes last written to the file, by identity. */
  lastWritten: Uint8Array | null = null

  constructor(
    readonly uri: URI,
    /** The file as last read or written, which the app opens. */
    public bytes: Uint8Array
  ) {}

  dispose(): void {
    this.session?.dispose('The document closed')
    this.session = null
  }
}

export class TomadoraEditorProvider implements vscode.CustomEditorProvider<TomadoraDocument> {
  private readonly changed = new Emitter<
    vscode.CustomDocumentContentChangeEvent<TomadoraDocument>
  >()
  readonly onDidChangeCustomDocument = this.changed.event
  private readonly documents = new Set<TomadoraDocument>()

  constructor(private readonly deps: HostDeps) {}

  async openCustomDocument(
    uri: URI,
    { backupId, untitledDocumentData }: vscode.CustomDocumentOpenContext
  ): Promise<TomadoraDocument> {
    // A backup holds the edits that were unsaved when the editor last closed.
    const source = backupId ? this.deps.parseURI(backupId) : uri
    const bytes = untitledDocumentData ?? (await this.deps.readFile(source))
    const document = new TomadoraDocument(uri, bytes)
    this.documents.add(document)
    return document
  }

  resolveCustomEditor(document: TomadoraDocument, panel: vscode.WebviewPanel): void {
    const { deps } = this
    panel.webview.options = { enableScripts: true, localResourceRoots: [deps.scriptRoot] }
    const session = new EditorSession(
      panel,
      deps.exportTimeoutMs ?? EXPORT_TIMEOUT_MS,
      deps.strings.noAnswer
    )
    document.session?.dispose(deps.strings.editorClosed)
    document.session = session
    const listening = panel.webview.onDidReceiveMessage((data) => {
      const message = readViewMessage(data)
      if (message) this.receive(document, session, message)
    })
    panel.onDidDispose(() => {
      listening.dispose()
      session.dispose(deps.strings.editorClosed)
      if (document.session === session) document.session = null
      if (!document.session) this.documents.delete(document)
    })
    this.render(session)
  }

  /** Shows the page again for every editor whose app has not answered, after the address changed. */
  refresh(): void {
    for (const document of this.documents) {
      if (document.session && !document.session.connected) this.render(document.session)
    }
  }

  private render(session: EditorSession): void {
    const app = this.deps.appURL()
    session.panel.webview.html = this.deps.page(session.panel.webview, app)
    if (!app.ok) this.deps.warnAppURL(app)
  }

  private receive(
    document: TomadoraDocument,
    session: EditorSession,
    message: HeardViewMessage
  ): void {
    switch (message.type) {
      case 'connected':
        session.connected = true
        session.post({ type: 'open', name: fileName(document.uri), bytes: document.bytes })
        break
      case 'opened':
        break
      case 'open-failed':
        this.deps.showError(this.deps.strings.openFailed(message.message))
        break
      case 'edited':
        // Only unsaved edits make the editor dirty; it is clean again once it saves.
        if (message.edited) this.changed.fire({ document })
        break
      case 'save':
        void this.keep(document, message.bytes)
          .then(() => session.post({ type: 'saved', id: message.id }))
          .catch((error: unknown) =>
            session.post({ type: 'save-failed', id: message.id, message: errorMessage(error) })
          )
        break
      case 'exported':
      case 'export-failed':
        session.exported(message)
    }
  }

  /**
   * Keeps what the app saved through the editor's own save, which writes `pendingSave`. When the
   * editor did not save, as when it was not dirty, the bytes are written here instead.
   */
  async keep(document: TomadoraDocument, bytes: Uint8Array): Promise<void> {
    document.pendingSave = bytes
    try {
      await this.deps.saveEditor(document.uri)
    } catch (error) {
      if (document.pendingSave === bytes) document.pendingSave = null
      throw error
    }
    if (document.lastWritten === bytes) return
    if (document.pendingSave !== bytes) throw new Error(this.deps.strings.notSaved)
    document.pendingSave = null
    await this.write(document, document.uri, bytes)
  }

  private sessionOf(document: TomadoraDocument): EditorSession {
    if (!document.session) throw new Error(this.deps.strings.editorClosed)
    return document.session
  }

  private async write(document: TomadoraDocument, target: URI, bytes: Uint8Array) {
    await this.deps.writeFile(target, bytes)
    if (target.toString() !== document.uri.toString()) return
    document.bytes = bytes
    document.lastWritten = bytes
  }

  async saveCustomDocument(
    document: TomadoraDocument,
    cancellation?: vscode.CancellationToken
  ): Promise<void> {
    const pending = document.pendingSave
    document.pendingSave = null
    const bytes = pending ?? (await this.sessionOf(document).exportFile())
    if (cancellation?.isCancellationRequested) return
    await this.write(document, document.uri, bytes)
  }

  async saveCustomDocumentAs(
    document: TomadoraDocument,
    destination: URI,
    cancellation?: vscode.CancellationToken
  ): Promise<void> {
    const bytes = await this.sessionOf(document).exportFile()
    if (cancellation?.isCancellationRequested) return
    await this.write(document, destination, bytes)
  }

  async revertCustomDocument(document: TomadoraDocument): Promise<void> {
    const bytes = await this.deps.readFile(document.uri)
    document.bytes = bytes
    document.pendingSave = null
    const { session } = document
    if (session?.connected) session.post({ type: 'open', name: fileName(document.uri), bytes })
  }

  /**
   * Writes the document as the app has it to the editor's backup. Asking the app for its file
   * counts its edits saved there, as any export does; the editor stays dirty until it saves.
   */
  async backupCustomDocument(
    document: TomadoraDocument,
    { destination }: vscode.CustomDocumentBackupContext,
    cancellation?: vscode.CancellationToken
  ): Promise<vscode.CustomDocumentBackup> {
    const bytes = await this.sessionOf(document).exportFile()
    if (!cancellation?.isCancellationRequested) await this.deps.writeFile(destination, bytes)
    return {
      id: destination.toString(),
      delete: () => {
        void Promise.resolve(this.deps.deleteFile(destination)).catch(() => undefined)
      }
    }
  }
}
