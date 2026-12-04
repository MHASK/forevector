/**
 * The page the editor shows for a document: an empty page that frames the web app once its script
 * runs, as only the script knows the page's own origin to name as the app's embedder. Its content
 * security policy allows that script alone, and frames from the app's origin alone. Without a
 * usable address it shows how to set one, and runs nothing.
 */
import type { AppURL } from '../app-url'

export interface PageStrings {
  /** Shown while the app loads. */
  connecting: string
  /** Shown when the app has not answered for a while, naming its address. */
  unreachable: string
  /** Shown instead of the app when the setting names no usable address. */
  setup: string
}

export interface PageOptions {
  app: AppURL
  /** The page script's address in the webview (`asWebviewUri`). */
  scriptURI: string
  /** A fresh random value for this page's script and style. */
  nonce: string
  /** The editor's display language, for the page's `lang`. */
  language: string
  strings: PageStrings
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}

/** Text made safe for HTML content and quoted attributes. */
export function escapeHTML(text: string): string {
  return text.replace(/[&<>"']/g, (character) => ESCAPES[character] ?? character)
}

const STYLE = `
html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden;
  background: var(--vscode-editor-background); color: var(--vscode-foreground);
  font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); }
iframe { display: block; width: 100%; height: 100%; border: 0; }
#status { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center;
  margin: 0; padding: 24px; text-align: center; line-height: 1.5; }
#status[hidden] { display: none; }
`

/** The page's HTML. */
export function editorPage({ app, scriptURI, nonce, language, strings }: PageOptions): string {
  const lang = escapeHTML(language)
  const style = `<style nonce="${nonce}">${STYLE}</style>`
  if (!app.ok) {
    const policy = `default-src 'none'; style-src 'nonce-${nonce}'`
    return (
      `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">` +
      `<meta http-equiv="Content-Security-Policy" content="${policy}">${style}</head>` +
      `<body><p id="status" role="status">${escapeHTML(strings.setup)}</p></body></html>`
    )
  }
  // An origin, as `URL` writes it, and the nonce hold nothing HTML or the policy would read.
  const policy = [
    "default-src 'none'",
    `frame-src ${app.origin}`,
    `script-src 'nonce-${nonce}'`,
    `style-src 'nonce-${nonce}'`
  ].join('; ')
  const data = [
    ['app-url', app.url],
    ['connecting', strings.connecting],
    ['unreachable', strings.unreachable]
  ]
    .map(([name, value]) => ` data-${name}="${escapeHTML(value)}"`)
    .join('')
  return (
    `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">` +
    `<meta http-equiv="Content-Security-Policy" content="${policy}">${style}</head>` +
    `<body${data}><p id="status" role="status">${escapeHTML(strings.connecting)}</p>` +
    `<script nonce="${nonce}" src="${escapeHTML(scriptURI)}"></script></body></html>`
  )
}
