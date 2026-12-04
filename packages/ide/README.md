# Tomadora for VS Code and Cursor

Opens Tomadora design files (`.fig`, `.jam`, `.deck`) in an editor tab, using the Tomadora web app you run. The file stays on your disk: the editor reads it, the app edits it inside the tab, and saving writes it back.

## How it works

- The editor tab is a webview that frames the Tomadora web app at the address in the `tomadora.appUrl` setting. It names its own origin as the app's embedder, and the app answers only that origin.
- The extension sends the file's bytes to the app. Unsaved edits in the app mark the tab as dirty.
- Saving from the editor (⌘S with the tab focused, File › Save, Save As, or the prompt when closing) asks the app for the document and writes it.
- Saving inside the app (⌘S while the app has focus, its menu, or autosave) runs the editor's own Save, so the tab is clean afterwards.
- Revert reads the file again and opens it in the app.
- Backups for hot exit ask the app for the document too.
- The webview's content security policy allows its own script, and frames from the app's origin only.
- Nothing else is loaded, and the extension makes no network calls itself.

## Settings

| Setting | Default | Notes |
| --- | --- | --- |
| `tomadora.appUrl` | empty | The Tomadora web app, such as `http://localhost:1440` for a dev server on this computer. Use plain http only for `localhost`, `127.0.0.1`, `[::1]` or `*.localhost`. Any other host needs https. Addresses with a name or password are refused. Files open only once this is set. |

The app at that address must:

- allow being framed;
- accept `vscode-webview://…` as an embedder origin. This build of the app does, in its embed package's `readEmbedderOrigin`.

## Build

From the repository root, with the repository's Bun (1.4.4) on `PATH`:

```sh
cd packages/ide
bun run build      # dist/extension.js (Node, CommonJS, `vscode` left external) and dist/webview.js
bun run test       # host logic with fakes, page and address rules, translations
bun run typecheck
```

There is no `.vsix`, and nothing is published.

## Manual test

1. Start the web app: `bun run dev` at the repository root serves it at `http://localhost:1440`.
2. Build this package (see above).
3. Run `code --extensionDevelopmentPath="$PWD/packages/ide" --disable-extensions /path/to/a/folder/with/a.fig`. For Cursor, run `cursor --extensionDevelopmentPath=…` instead.
4. Open a `.fig` file. The tab says the address isn't set and offers **Open Settings**. Set **Tomadora: App URL** to `http://localhost:1440`. The tab reloads the app and opens the file.
5. Draw a rectangle. The tab shows the dirty dot.
6. Press ⌘S with the app focused. The dot clears, and the file on disk changes (check its modified time).
7. Draw again, then click the tab title so the editor has focus and press ⌘S. The file is written again.
8. Run **File › Save As…** to a new name, and check that the new file opens in Tomadora.
9. Draw again, then run **File › Revert File**. The drawing goes, and the saved file shows.
10. Draw again, then quit the editor with hot exit on (the default). Reopen it: the tab comes back dirty, with the drawing.
11. Stop the dev server and reopen the file. After about 15 seconds, the tab says Tomadora isn't answering. Start the server again: the tab connects.
12. Set the address to `http://example.com`. The tab says the address can't be used, since plain http is for this computer only.

### Limits

- While the app has the keyboard focus, the editor's own shortcuts, such as ⌘W or ⌘P, go to the app. Click the tab title first to use them.
- Asking the app for the document counts its edits as saved in the app. This happens for backups too. The editor tab stays dirty until it saves.
- If the webview reloads, the app opens the file as last saved. It doesn't keep the unsaved edits.
- Arabic is shown only where the editor has an Arabic display language installed.
