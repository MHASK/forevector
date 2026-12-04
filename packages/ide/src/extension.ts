/**
 * Tomadora for VS Code and the editors built on it, such as Cursor: opens `.fig`, `.jam` and
 * `.deck` files in the Tomadora web app, shown inside the editor, and saves them back to disk.
 * The app's address is the `tomadora.appUrl` setting; nothing is loaded until it is set.
 */
/* oxlint-disable @open-pencil/structure/no-mixed-case-acronym-identifiers -- VS Code's API names its `Uri` this way. */
import { randomBytes } from 'node:crypto'

import * as vscode from 'vscode'

import { readAppURL, type AppURL } from './app-url'
import { editorPage } from './host/page'
import { TomadoraEditorProvider, type HostDeps } from './host/provider'

/** The custom editor's id, as `package.json` contributes it. */
export const VIEW_TYPE = 'tomadora.editor'
const APP_URL_SETTING = 'tomadora.appUrl'

function appURL(): AppURL {
  return readAppURL(vscode.workspace.getConfiguration().get(APP_URL_SETTING))
}

function warnAppURL(app: Extract<AppURL, { ok: false }>): void {
  const message =
    app.problem === 'empty'
      ? vscode.l10n.t('Set the address of your Tomadora app to open this file.')
      : vscode.l10n.t(
          'Tomadora can’t use the address “{0}”. Use https, or http for an app on this computer.',
          app.given
        )
  const openSettings = vscode.l10n.t('Open Settings')
  void Promise.resolve(vscode.window.showWarningMessage(message, openSettings)).then((choice) =>
    choice === openSettings
      ? vscode.commands.executeCommand('workbench.action.openSettings', APP_URL_SETTING)
      : undefined
  )
}

export function activate(context: vscode.ExtensionContext): void {
  const scriptRoot = vscode.Uri.joinPath(context.extensionUri, 'dist')
  const deps: HostDeps = {
    readFile: (uri) => vscode.workspace.fs.readFile(uri),
    writeFile: (uri, bytes) => vscode.workspace.fs.writeFile(uri, bytes),
    deleteFile: (uri) => vscode.workspace.fs.delete(uri),
    parseURI: (value) => vscode.Uri.parse(value),
    saveEditor: (uri) => vscode.workspace.save(uri),
    appURL,
    scriptRoot,
    page: (webview, app) =>
      editorPage({
        app,
        scriptURI: webview.asWebviewUri(vscode.Uri.joinPath(scriptRoot, 'webview.js')).toString(),
        nonce: randomBytes(16).toString('hex'),
        language: vscode.env.language,
        strings: {
          connecting: vscode.l10n.t('Opening Tomadora…'),
          unreachable: app.ok
            ? vscode.l10n.t(
                'Tomadora isn’t answering at {0}. Start it, or change the address in Settings.',
                app.url
              )
            : '',
          setup: vscode.l10n.t('Set the address of your Tomadora app to open this file.')
        }
      }),
    warnAppURL,
    showError: (message) => void vscode.window.showErrorMessage(message),
    strings: {
      editorClosed: vscode.l10n.t('This file’s editor is closed.'),
      noAnswer: vscode.l10n.t('Tomadora didn’t answer in time.'),
      openFailed: (reason) => vscode.l10n.t('Tomadora couldn’t open this file: {0}', reason),
      notSaved: vscode.l10n.t('The file wasn’t saved.')
    }
  }
  const provider = new TomadoraEditorProvider(deps)
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(VIEW_TYPE, provider, {
      // The app keeps its document in memory, so its page stays alive behind other tabs.
      webviewOptions: { retainContextWhenHidden: true },
      supportsMultipleEditorsPerDocument: false
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(APP_URL_SETTING)) provider.refresh()
    })
  )
}
