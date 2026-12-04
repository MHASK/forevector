import { describe, expect, test } from 'bun:test'

import type * as vscode from 'vscode'

import { asDouble } from '@open-pencil/test-support/doubles'

import { readAppURL, type AppURL } from '../src/app-url'
import { TomadoraEditorProvider, type HostDeps, type TomadoraDocument } from '../src/host/provider'
import { Emitter } from '../src/host/requests'
import type { HostMessage, ViewMessage } from '../src/messages'

// oxlint-disable-next-line @open-pencil/structure/no-mixed-case-acronym-identifiers -- VS Code's own name.
type URI = vscode.Uri

function uri(value: string): URI {
  const path = new URL(value).pathname
  return asDouble<URI>({ scheme: 'file', path, fsPath: path, toString: () => value })
}

const bytes = (...values: number[]) => new Uint8Array(values)

/** A webview panel whose page is the test: it records what the extension posts, and replies. */
function fakePanel() {
  const received = new Emitter<unknown>()
  const disposed = new Emitter<void>()
  const posted: HostMessage[] = []
  const webview = {
    options: {},
    html: '',
    cspSource: 'vscode-webview://test',
    onDidReceiveMessage: received.event,
    postMessage: (message: HostMessage) => {
      posted.push(message)
      return Promise.resolve(true)
    },
    // oxlint-disable-next-line @open-pencil/structure/no-mixed-case-acronym-identifiers -- VS Code's own name.
    asWebviewUri: (value: URI) => value
  }
  const panel = { webview, active: true, onDidDispose: disposed.event }
  return {
    panel: asDouble<vscode.WebviewPanel>(panel),
    webview,
    posted,
    send: (message: ViewMessage | Record<string, unknown>) => received.fire(message),
    close: () => disposed.fire()
  }
}

function setup(options: { app?: AppURL; saveEditor?: HostDeps['saveEditor'] } = {}) {
  const files = new Map<string, Uint8Array>([['file:///work/Landing.fig', bytes(1, 2, 3)]])
  const writes: string[] = []
  const warnings: string[] = []
  const errors: string[] = []
  const deps: HostDeps = {
    readFile: async (target) => {
      const found = files.get(target.toString())
      if (!found) throw new Error(`no file ${target.toString()}`)
      return found
    },
    writeFile: async (target, content) => {
      writes.push(target.toString())
      files.set(target.toString(), content)
    },
    deleteFile: async (target) => {
      files.delete(target.toString())
    },
    parseURI: uri,
    saveEditor: options.saveEditor ?? (async () => undefined),
    appURL: () => options.app ?? readAppURL('http://localhost:1440'),
    scriptRoot: uri('file:///ext/dist'),
    page: (_webview, app) => (app.ok ? `page for ${app.url}` : `setup: ${app.problem}`),
    warnAppURL: (app) => warnings.push(app.problem),
    showError: (message) => errors.push(message),
    strings: {
      editorClosed: 'closed',
      noAnswer: 'no answer',
      openFailed: (reason) => `could not open: ${reason}`,
      notSaved: 'not saved'
    },
    exportTimeoutMs: 50
  }
  const provider = new TomadoraEditorProvider(deps)
  const dirty: TomadoraDocument[] = []
  provider.onDidChangeCustomDocument(({ document }) => dirty.push(document))
  return { provider, files, writes, warnings, errors, dirty, deps }
}

async function openEditor(env: ReturnType<typeof setup>, path = 'file:///work/Landing.fig') {
  const document = await env.provider.openCustomDocument(uri(path), {
    backupId: undefined,
    untitledDocumentData: undefined
  })
  const view = fakePanel()
  env.provider.resolveCustomEditor(document, view.panel)
  return { document, view }
}

/** Answers the next `export` the page receives with `content`. */
function answerExport(view: ReturnType<typeof fakePanel>, content: Uint8Array) {
  const request = view.posted.findLast((message) => message.type === 'export')
  if (request?.type !== 'export') throw new Error('no export was asked for')
  view.send({ type: 'exported', id: request.id, bytes: content })
}

const tick = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0)
  })

describe('opening', () => {
  test('frames the app with scripts on, and sends the file once the app answers', async () => {
    const env = setup()
    const { view } = await openEditor(env)
    expect(view.webview.html).toBe('page for http://localhost:1440/')
    expect(view.webview.options).toEqual({
      enableScripts: true,
      localResourceRoots: [env.deps.scriptRoot]
    })
    expect(view.posted).toEqual([])
    view.send({ type: 'connected' })
    expect(view.posted).toEqual([{ type: 'open', name: 'Landing.fig', bytes: bytes(1, 2, 3) }])
  })

  test('opens from a backup when the editor restores one', async () => {
    const env = setup()
    env.files.set('file:///backups/1', bytes(9))
    const document = await env.provider.openCustomDocument(uri('file:///work/Landing.fig'), {
      backupId: 'file:///backups/1',
      untitledDocumentData: undefined
    })
    expect(document.bytes).toEqual(bytes(9))
    expect(document.uri.toString()).toBe('file:///work/Landing.fig')
  })

  test('shows the setup page and a warning without a usable address', async () => {
    const env = setup({ app: readAppURL('') })
    const { view } = await openEditor(env)
    expect(view.webview.html).toBe('setup: empty')
    expect(env.warnings).toEqual(['empty'])
  })

  test('says when the app cannot open the file', async () => {
    const env = setup()
    const { view } = await openEditor(env)
    view.send({ type: 'open-failed', message: 'not a Figma file' })
    expect(env.errors).toEqual(['could not open: not a Figma file'])
  })

  test('ignores messages that are not the page’s', async () => {
    const env = setup()
    const { view } = await openEditor(env)
    view.send({ type: 'open', name: 'x.fig', bytes: bytes(1) })
    view.send({ type: 'save', id: 0, bytes: bytes(1) })
    view.send({ type: 'edited', edited: 'yes' })
    expect(view.posted).toEqual([])
    expect(env.dirty).toEqual([])
  })
})

describe('editing and saving', () => {
  test('unsaved edits in the app make the editor dirty', async () => {
    const env = setup()
    const { document, view } = await openEditor(env)
    view.send({ type: 'edited', edited: true })
    view.send({ type: 'edited', edited: false })
    expect(env.dirty).toEqual([document])
  })

  test('the editor’s Save asks the app for the file and writes it', async () => {
    const env = setup()
    const { document, view } = await openEditor(env)
    const saving = env.provider.saveCustomDocument(document)
    answerExport(view, bytes(4, 5))
    await saving
    expect(env.files.get('file:///work/Landing.fig')).toEqual(bytes(4, 5))
    expect(document.bytes).toEqual(bytes(4, 5))
  })

  test('Save As writes the new file and leaves the open one as it was', async () => {
    const env = setup()
    const { document, view } = await openEditor(env)
    const saving = env.provider.saveCustomDocumentAs(document, uri('file:///work/Copy.fig'))
    answerExport(view, bytes(6))
    await saving
    expect(env.files.get('file:///work/Copy.fig')).toEqual(bytes(6))
    expect(document.bytes).toEqual(bytes(1, 2, 3))
  })

  test('a save fails when the app refuses or does not answer', async () => {
    const env = setup()
    const { document, view } = await openEditor(env)
    const refused = env.provider.saveCustomDocument(document)
    const request = view.posted.findLast((message) => message.type === 'export')
    if (request?.type !== 'export') throw new Error('no export')
    view.send({ type: 'export-failed', id: request.id, message: 'No document is open' })
    await expect(refused).rejects.toThrow('No document is open')
    await expect(env.provider.saveCustomDocument(document)).rejects.toThrow('no answer')
    expect(env.writes).toEqual([])
  })

  test('a save the app starts goes through the editor’s Save, which writes what the app sent', async () => {
    const saved: string[] = []
    let provider: TomadoraEditorProvider | null = null
    let open: TomadoraDocument | null = null
    const env = setup({
      saveEditor: async (target) => {
        saved.push(target.toString())
        if (provider && open) await provider.saveCustomDocument(open)
        return target
      }
    })
    provider = env.provider
    const { document, view } = await openEditor(env)
    open = document
    view.send({ type: 'save', id: 7, bytes: bytes(8, 8) })
    await tick()
    await tick()
    expect(saved).toEqual(['file:///work/Landing.fig'])
    expect(env.files.get('file:///work/Landing.fig')).toEqual(bytes(8, 8))
    expect(view.posted.filter((message) => message.type === 'export')).toEqual([])
    expect(view.posted.at(-1)).toEqual({ type: 'saved', id: 7 })
  })

  test('a save the app starts is written directly when the editor does not save', async () => {
    const env = setup({ saveEditor: async () => undefined })
    const { view } = await openEditor(env)
    view.send({ type: 'save', id: 3, bytes: bytes(5) })
    await tick()
    await tick()
    expect(env.files.get('file:///work/Landing.fig')).toEqual(bytes(5))
    expect(view.posted.at(-1)).toEqual({ type: 'saved', id: 3 })
  })

  test('a save the app starts that fails tells the app why', async () => {
    const env = setup({
      saveEditor: async () => {
        throw new Error('disk full')
      }
    })
    const { document, view } = await openEditor(env)
    view.send({ type: 'save', id: 4, bytes: bytes(5) })
    await tick()
    await tick()
    expect(view.posted.at(-1)).toEqual({ type: 'save-failed', id: 4, message: 'disk full' })
    expect(document.pendingSave).toBeNull()
  })
})

describe('revert, backup and closing', () => {
  test('revert reads the file again and opens it in the app', async () => {
    const env = setup()
    const { document, view } = await openEditor(env)
    view.send({ type: 'connected' })
    env.files.set('file:///work/Landing.fig', bytes(7, 7))
    await env.provider.revertCustomDocument(document)
    expect(document.bytes).toEqual(bytes(7, 7))
    expect(view.posted.at(-1)).toEqual({ type: 'open', name: 'Landing.fig', bytes: bytes(7, 7) })
  })

  test('a backup writes the app’s file to the editor’s backup, and deletes it after', async () => {
    const env = setup()
    const { document, view } = await openEditor(env)
    const destination = uri('file:///backups/2')
    const backingUp = env.provider.backupCustomDocument(document, { destination })
    answerExport(view, bytes(2, 2))
    const backup = await backingUp
    expect(backup.id).toBe('file:///backups/2')
    expect(env.files.get('file:///backups/2')).toEqual(bytes(2, 2))
    backup.delete()
    await tick()
    expect(env.files.has('file:///backups/2')).toBe(false)
    expect(env.files.get('file:///work/Landing.fig')).toEqual(bytes(1, 2, 3))
  })

  test('closing the editor refuses what still waits on it, and later saves', async () => {
    const env = setup()
    const { document, view } = await openEditor(env)
    const waiting = env.provider.saveCustomDocument(document)
    view.close()
    await expect(waiting).rejects.toThrow('closed')
    await expect(env.provider.saveCustomDocument(document)).rejects.toThrow('closed')
  })

  test('a changed address shows the page again only where the app has not answered', async () => {
    let app = readAppURL('')
    const env = setup()
    env.deps.appURL = () => app
    const waiting = await openEditor(env)
    const answered = await openEditor(env, 'file:///work/Landing.fig')
    answered.view.send({ type: 'connected' })
    app = readAppURL('https://design.example.com/app/')
    env.provider.refresh()
    expect(waiting.view.webview.html).toBe('page for https://design.example.com/app/')
    expect(answered.view.webview.html).toBe('setup: empty')
  })
})
