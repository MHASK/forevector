# Release packages and native artifacts

`src/forevector/` builds, signs and publishes the desktop app (`release:mac`, `release:linux`). `src/native/` verifies updater signatures, `src/notices/` writes the desktop app's third-party notices, `src/sourcemaps/` uploads the web app's source maps, and `src/changelog/` and `src/release-notes/` check the changelog. Cross-directory imports within this package use `#release/*`; sibling modules remain relative.

## Onnich releases

Onnich publishes its macOS app from a Mac, with the Developer ID certificate in the keychain, so no signing secret leaves it. Installed apps update from the repository's GitHub releases.

**Once per Mac**

- Store the notarization credentials under the profile named in `desktop/forevector-release.json`: `xcrun notarytool store-credentials forevector`. Use an app-specific password from account.apple.com.
- Put the updater's private key at `~/.tauri/forevector-updater.key` and its password at `~/.tauri/forevector-updater.password`. Its public half is `desktop/updater.key.pub`, and every installed app trusts only that key, so keep a backup of both files in a password manager. Losing them means everyone reinstalls by hand.

**Each release**

1. Raise the version in `package.json`, `desktop/tauri.conf.json`, `desktop/Cargo.toml` and the `onnich` entry of `Cargo.lock`, and write its `## X.Y.Z — YYYY-MM-DD` section in `CHANGELOG.md`. That section becomes the release notes, both on GitHub and in the app's Software Update window.
2. Commit, and push the commit to the repository in `desktop/forevector-release.json`.
3. Run `bun run release:mac` to build and verify into `target/forevector-release/<version>`. Then run `bun run release:mac --publish` to publish release `v<version>` (`src/forevector/mac.ts`). Add `--universal` for one app that also runs on Intel Macs; it needs `rustup target add x86_64-apple-darwin`.

The script builds with the team server, the feed and the updater public key compiled in. It notarizes and staples the app, then packs and signs the updater archive, bound to its version because the app sets `requireSignedVersion`. It makes the disk image from the stapled app, then notarizes and staples that too. It uploads everything to a draft first, then publishes the release as latest and checks the feed.

Each build reads `https://github.com/<repository>/releases/latest/download/latest.json`. GitHub's latest release is never a draft or a pre-release, so every release, betas included, is published as neither. A build made without the feed and key, such as `bun tauri build`, does not update itself (`desktop/src/updates.rs`).
