# Changelog

## Unreleased

## 0.18.0-beta.6 — 2026-12-05

Tomadora is now Onnich; the app, site and team server move to onnich.com.

Onnich has its own mark, big files save and switch pages without stalling, resizing keeps up with the pointer, and agents in a shared file answer only to the people you approved.

### Added

- The canvas can be drawn on the GPU, as an opt-in beta: choose GPU (beta) in Settings → General → Renderer. Auto keeps the Classic renderer for now, and GPU (beta) is unavailable on a device without WebGPU or WebGL 2.

### Changed

- The Onnich mark replaces the dino as the app icon, on the loading screens, and in emails.
- Updates download on their own and then show "Ready — restart to update" with See changes and Restart. Closing the notice puts that update off for a day. Check for Updates… (in the Onnich menu on macOS, in Help elsewhere) shows "Checking for updates…" and then the answer, in the same notices.
- The Home sidebar starts with one switcher for your workspaces, This device, and your account. Each team lists its projects under it, the storage card is gone, and the sidebar no longer scrolls sideways.
- The File menu is one list with a single left edge, checkmarks in their own column, and related items grouped together. The missing-font notice is easier to read.
- In the browser, a new version shows as a line in the main menu and on Home instead of a notice over your file, and a page with a file open is never reloaded under you.
- Saving a big file runs in short steps that give way to your typing and dragging, and each save does less work: about a quarter less on a large file.
- Switching pages on big files stalls less: the longest pause on a first visit is about half what it was. In a shared file, joining no longer loads every page, and a page's shared changes come in a few at a time.
- After this update you may be asked to sign in to your team server once more and to pick the Onnich provider again in Settings → AI. Agents you connected over MCP may need to be connected again from Settings → AI.

### Fixed

- Resizing frames and auto layout frames on big files keeps up with the pointer, with no hitch when you let go, and typing in big files responds about twice as fast.
- When the program behind an agent quits or crashes, the agent leaves the file within about 10 seconds and releases the layers it held. The prompt it was running goes back in the queue, and the agent picks it up again when it returns.
- In a shared file, an agent's approval no longer follows a display name: someone who takes an approved person's name shows as "Name 2" and is asked about again.
- Agent tools that change layers, such as status, specs, patches, lint fixes, and animations, respect the layers other people hold. Tools that only move the view, such as zoom to fit, no longer hold layers.
- A save that keeps failing, for example while you are offline, waits longer between tries instead of retrying at once.

## 0.18.0-beta.5 — 2026-12-04

Dragging and resizing stay fast on large files, and branch actions moved into the layers panel.

### Changed

- Merge into main… and Resolve conflicts… are in the layers panel's branch menu. The properties header shows the branch's status only, and review actions sit in a footer on the Changes and Checks tabs.

### Fixed

- Dragging and resizing on large files is faster. Resizing six layers at once takes about 10 ms a frame instead of 32, and dragging a frame with 4,800 layers about 5 ms instead of 32. A drag starts about 4 ms after you press instead of 25.
- Finishing a big resize takes under a second instead of 42, and nudging 1,500 selected layers takes 0.06 s instead of 30.
- Each auto layout frame lays out once per edit, including undo, paste, align, and edits in the properties panel.
- Reviews: the status is right after changes were requested, the Changes count matches its list, the Reviews list matches its count, and a branch made before main was edited compares and merges.
- HTML import keeps the classes and attributes on `<body>`.
- A team server runs live collaboration on a thread of its own, so a busy room no longer holds up sign-in and file requests, and it tries a database connection that timed out once more.
- Package details point to Onnich's repository.

## 0.18.0-beta.4 — 2026-12-04

Big team files open again, and setting up or joining a workspace takes a full page instead of a dialog.

### Added

- New workspace, New team, and Join open as full pages, and a workspace's Members, Groups, and Settings share one window.
- Invitations waiting for you show in the workspace menu and on the first-run screens, where you can accept them.

### Fixed

- Big team files open without crashing the browser: each layer shares only what differs from its defaults, so a file with 20,000 layers uses about a third of the memory.
- The Linux `.deb` names Onnich's contributors as its maintainer, and the desktop app answers only to `onnich://` links (and `forevector://` ones from earlier builds).

## 0.18.0-beta.3 — 2026-12-04

Onnich now runs on Linux, and a team's server can keep the team's shared files.

### Added

- Onnich for Linux (x86-64), as a `.deb` package and an AppImage. Both update themselves from this repository's releases, as the macOS app does. Signing in to a team server opens your browser, and `onnich://` links, such as invitations, open the app.
- First-run screens that set up your team and sign you in to its server, starting with the server's own sign-in providers.
- Settings opens as a full-window page with search.
- A team's server can keep its shared files, with teams and projects to organize them.
- Editor improvements: Figma Motion keyframes and presets survive opening and saving `.fig` files and play when presenting; specs are Markdown documents on the canvas; Sketch files open; libraries' styles and variables can be used on their own.

### Changed

- The dino icon is redrawn on a cream badge.
- The Draw and Motion modes are hidden for now.
- Opening a `.fig` file is about 30% faster, and open files use less memory.

### Fixed

- Reviews, comments, export, interface scale, and the file tab strip had fixes throughout.
- Boolean operations keep image fills and blend modes, and many `.fig`, `.pen`, and vector-editing details match Figma more closely.

## 0.18.0-beta.2 — 2026-12-03

The first Onnich desktop release. Install it from the disk image once; after that the app updates itself from this repository's releases.

### Added

- The macOS app looks for a new release shortly after it opens, and when you choose Help → Check for Updates…. It shows the release notes, downloads the update, and installs it when you restart. It installs only updates signed with the Onnich release key, and you can turn the launch check off in Settings → General.
- A team's build starts Connect to server on its team's address, `https://onnich.com` for this one.

### Changed

- The app is now called Onnich, with the dino as its icon. It keeps its settings and files from earlier builds.
- Live rooms send at most 20 cursor updates a second, which keeps relayed connections light.
- Help → Report a problem and the desktop download link point to this repository.

### Fixed

- Joining a shared file no longer duplicates its layers: the app loads the whole stored file before it syncs with the room.
- Activity Monitor and crash reports name the app's process Onnich.
