/**
 * The part of the editor's extension API this extension uses, as VS Code 1.86 declares it
 * (`@types/vscode`, which the repository does not install). The editor provides the module at run
 * time; the build leaves it out (`--external vscode`).
 */
/* oxlint-disable @open-pencil/structure/no-mixed-case-acronym-identifiers -- VS Code's own names. */
declare module 'vscode' {
  export interface Disposable {
    dispose(): unknown
  }

  export type Event<T> = (listener: (event: T) => unknown) => Disposable

  export class EventEmitter<T> {
    readonly event: Event<T>
    fire(data: T): void
    dispose(): void
  }

  export interface CancellationToken {
    readonly isCancellationRequested: boolean
    readonly onCancellationRequested: Event<unknown>
  }

  export class Uri {
    static parse(value: string): Uri
    static joinPath(base: Uri, ...pathSegments: string[]): Uri
    readonly scheme: string
    readonly path: string
    readonly fsPath: string
    toString(): string
  }

  export interface CustomDocument {
    readonly uri: Uri
    dispose(): void
  }

  export interface CustomDocumentOpenContext {
    readonly backupId: string | undefined
    readonly untitledDocumentData: Uint8Array | undefined
  }

  export interface CustomDocumentBackup {
    readonly id: string
    delete(): void
  }

  export interface CustomDocumentBackupContext {
    readonly destination: Uri
  }

  export interface CustomDocumentContentChangeEvent<T extends CustomDocument = CustomDocument> {
    readonly document: T
  }

  export interface WebviewOptions {
    readonly enableScripts?: boolean
    readonly localResourceRoots?: readonly Uri[]
  }

  export interface Webview {
    options: WebviewOptions
    html: string
    readonly cspSource: string
    readonly onDidReceiveMessage: Event<unknown>
    postMessage(message: unknown): PromiseLike<boolean>
    asWebviewUri(localResource: Uri): Uri
  }

  export interface WebviewPanel {
    readonly webview: Webview
    readonly active: boolean
    readonly onDidDispose: Event<void>
  }

  export interface CustomEditorProvider<T extends CustomDocument = CustomDocument> {
    readonly onDidChangeCustomDocument: Event<CustomDocumentContentChangeEvent<T>>
    openCustomDocument(
      uri: Uri,
      openContext: CustomDocumentOpenContext,
      token: CancellationToken
    ): PromiseLike<T> | T
    resolveCustomEditor(
      document: T,
      webviewPanel: WebviewPanel,
      token: CancellationToken
    ): PromiseLike<void> | void
    saveCustomDocument(document: T, cancellation: CancellationToken): PromiseLike<void>
    saveCustomDocumentAs(
      document: T,
      destination: Uri,
      cancellation: CancellationToken
    ): PromiseLike<void>
    revertCustomDocument(document: T, cancellation: CancellationToken): PromiseLike<void>
    backupCustomDocument(
      document: T,
      context: CustomDocumentBackupContext,
      cancellation: CancellationToken
    ): PromiseLike<CustomDocumentBackup>
  }

  export interface ExtensionContext {
    readonly subscriptions: Disposable[]
    readonly extensionUri: Uri
  }

  export interface WorkspaceConfiguration {
    get(section: string): unknown
  }

  export interface ConfigurationChangeEvent {
    affectsConfiguration(section: string): boolean
  }

  export interface FileSystem {
    readFile(uri: Uri): PromiseLike<Uint8Array>
    writeFile(uri: Uri, content: Uint8Array): PromiseLike<void>
    delete(uri: Uri, options?: { recursive?: boolean; useTrash?: boolean }): PromiseLike<void>
  }

  export namespace workspace {
    const fs: FileSystem
    function getConfiguration(section?: string): WorkspaceConfiguration
    const onDidChangeConfiguration: Event<ConfigurationChangeEvent>
    /** Saves the editor showing `uri`; undefined when it did not save or none shows it. */
    function save(uri: Uri): PromiseLike<Uri | undefined>
  }

  export namespace window {
    function registerCustomEditorProvider(
      viewType: string,
      provider: CustomEditorProvider,
      options?: {
        readonly webviewOptions?: { readonly retainContextWhenHidden?: boolean }
        readonly supportsMultipleEditorsPerDocument?: boolean
      }
    ): Disposable
    function showWarningMessage(
      message: string,
      ...items: string[]
    ): PromiseLike<string | undefined>
    function showErrorMessage(message: string, ...items: string[]): PromiseLike<string | undefined>
  }

  export namespace commands {
    function executeCommand(command: string, ...rest: unknown[]): PromiseLike<unknown>
  }

  export namespace env {
    const language: string
  }

  export namespace l10n {
    function t(message: string, ...args: (string | number | boolean)[]): string
  }
}
