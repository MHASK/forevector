# Tomadora Capture

A Chrome extension that copies a web page, or one part of it, so that it pastes into Tomadora as layers.

- **Copy this page** (toolbar popup, or Alt+Shift+P): copies the whole page as it shows now, including content that scripts built after loading.
- **Pick a part** (toolbar popup, or Alt+Shift+E): hover to outline an element, then click to copy it. Esc stops.
- Paste with ⌘V / Ctrl+V on Tomadora's canvas, on the web or the desktop app.

## What it copies

The copy is HTML whose elements carry their computed styles inline. Only the values that differ from the browser's defaults are written. The defaults are read from a hidden blank frame.

- `::before` and `::after` content become spans.
- Links and pictures keep full addresses.
- Small same-origin pictures and canvases are inlined.
- Form fields keep what's typed in them, except passwords and file inputs.
- Scripts, `noscript`, event handlers and frames are left out.

A comment marker and a `<meta name="tomadora-capture">` come first. They say where the copy came from and its size. The copy goes on the clipboard as both HTML and text, since the desktop app reads text only. Copies over 15 MB are refused, and the extension says so.

## Privacy

- It runs only when you click it or press its keys, on the tab you're in.
- Its permissions are `activeTab`, `scripting` and `clipboardWrite`. It has no host permissions.
- It makes no network calls and has no analytics. The copy goes to your clipboard only.

## Build and load

```sh
cd packages/chrome-capture
bun run build      # unpacked extension in dist/
bun run test
bun run typecheck
```

1. Open `chrome://extensions` and turn on Developer mode.
2. Click **Load unpacked** and pick `packages/chrome-capture/dist`.

Nothing is packed for a store.
