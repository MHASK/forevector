/**
 * A small project to try the canvas with before opening a folder: two phone screens and a section
 * title, in the same format a folder holds.
 */
import type { CanvasProject } from './project'

const STYLE = `<style>
body{margin:0;background:#fff}
.app{font-family:system-ui,sans-serif;color:#14161A;-webkit-font-smoothing:antialiased}
.lbl{font-size:11px;letter-spacing:.08em;text-transform:uppercase;font-weight:500;color:#646B78}
.card{border:1px solid #14161A1A;border-radius:8px;background:#fff;overflow:hidden}
.row{display:flex;align-items:center;gap:12px;padding:12px 16px;border-top:1px solid #14161A1A}
.row.first{border-top:0}
.mut{color:#646B78}
.btn{display:flex;align-items:center;justify-content:center;height:48px;border-radius:8px;background:#6047EC;color:#fff;font-size:15px;font-weight:500;text-decoration:none}
</style>`

function board(title: string, body: string, height: number): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
</head>
<body>
<x-dc>
<helmet>
${STYLE}
</helmet>
<div class="app" style="width: 390px; height: ${height}px; box-sizing: border-box; display: flex; flex-direction: column; background: #FFFFFF">
${body}
</div>
</x-dc>
</body>
</html>
`
}

const HOME = board(
  'Home',
  `  <header style="display: flex; align-items: center; justify-content: space-between; height: 56px; padding: 0 16px; border-bottom: 1px solid #14161A1A">
    <h1 style="margin: 0; font-size: 19px; font-weight: 600">Today</h1>
    <span class="lbl">Tue 2 Dec</span>
  </header>
  <main style="display: flex; flex-direction: column; gap: 20px; padding: 20px 16px">
    <section style="display: flex; flex-direction: column; gap: 4px">
      <span class="lbl">Good morning</span>
      <span style="font-size: 28px; font-weight: 600; letter-spacing: -.01em">Three things to ship</span>
      <span style="font-size: 15px" class="mut">Design review at 3 pm</span>
    </section>
    <section class="card">
      <div class="row first"><span style="flex: 1; font-size: 15px">Finish the onboarding flow</span><span class="lbl">Design</span></div>
      <div class="row"><span style="flex: 1; font-size: 15px">Write the release notes</span><span class="lbl">Docs</span></div>
      <div class="row"><span style="flex: 1; font-size: 15px">Review the icon set</span><span class="lbl">Brand</span></div>
    </section>
    <a href="#" class="btn">Start focus · 25 min</a>
    <p style="margin: 0; font-size: 13px; line-height: 1.5" class="mut">Ask your agent to add a screen, or select any element here and change it on the right.</p>
  </main>`,
  760
)

const SETTINGS = board(
  'Settings',
  `  <header style="display: flex; align-items: center; height: 56px; padding: 0 16px; border-bottom: 1px solid #14161A1A">
    <h1 style="margin: 0; font-size: 19px; font-weight: 600">Settings</h1>
  </header>
  <main style="display: flex; flex-direction: column; gap: 16px; padding: 20px 16px">
    <span class="lbl">Account</span>
    <section class="card">
      <div class="row first"><span style="flex: 1; font-size: 15px">Name</span><span class="mut" style="font-size: 15px">Sam</span></div>
      <div class="row"><span style="flex: 1; font-size: 15px">Theme</span><span class="mut" style="font-size: 15px">System</span></div>
    </section>
    <span class="lbl">Workspace</span>
    <section class="card">
      <div class="row first"><span style="flex: 1; font-size: 15px">Server</span><span class="mut" style="font-size: 15px">Self-hosted</span></div>
      <div class="row"><span style="flex: 1; font-size: 15px">Sync</span><span class="mut" style="font-size: 15px">Peer to peer</span></div>
    </section>
  </main>`,
  760
)

export function sampleProject(): CanvasProject {
  return {
    manifest: {
      v: 3,
      title: 'Sample canvas',
      boards: {
        'Home.dc.html': { x: 0, y: 0, w: 390, h: 760, title: 'Home · today' },
        'Settings.dc.html': { x: 470, y: 0, w: 390, h: 760, title: 'Settings' }
      },
      notes: {
        row1: { kind: 'title1', text: 'Phone · first screens', x: 0, y: -260, w: 240, maxW: 1600 }
      },
      order: ['Home.dc.html', 'Settings.dc.html'],
      pages: [],
      launch: { view: 'canvas' }
    },
    files: new Map([
      ['Home.dc.html', { name: 'Home.dc.html', source: HOME, dirty: false }],
      ['Settings.dc.html', { name: 'Settings.dc.html', source: SETTINGS, dirty: false }]
    ]),
    source: { kind: 'memory' },
    manifestDirty: false
  }
}
