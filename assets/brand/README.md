# Tomadora brand sources

The mark is the Tomadora dino, the red-orange T. rex drummer in a marching hat, rising from the
bottom edge of a cream squircle. The badge is the whole icon: it is never put on another tile.

- `mark.svg` (256px intrinsic) and `mark-micro.svg` (16px intrinsic) share a `0 0 1024 1024`
  viewBox. The squircle is a superellipse (n = 5, close to the macOS icon shape) drawn with line
  segments only, as `data-part="body"` in `#FFF1DE`. The art is a PNG embedded as
  `data-detail="art"`, clipped to the squircle.
- `mark.svg` shows the head, hat and neck (a 768px crop of the 1024px source art) and is used from
  32px up. `mark-micro.svg` crops tighter to the head and hat (256px embedded) for 16–24px.
- Both crops leave out the drumsticks and paint the drum strap in the outline color, so the neck
  reads cleanly where it leaves the badge.
- Dark artwork only changes the badge to `#F5DFC3`; monochrome artwork keeps the squircle alone.

Edit these SVGs, not generated files. Platform backgrounds, margins and dark colors live in
`tools/generate/brand/src/config.ts`:

- App icon, PWA and favicon: the badge fills the image, transparent outside the squircle.
- Desktop (macOS, Windows, Linux): the badge on the macOS grid, 824px on 1024 with a soft shadow.
- Apple Touch and maskable PWA: opaque cream squares the platform crops. The badge stands on the
  bottom edge, so the neck runs off the image; in the maskable icon the hat, eyes and snout stay in
  the central 80% safe circle.
- BIMI (`brand/bimi.svg`, the logo mail apps show beside the domain's messages): SVG Tiny
  Portable/Secure allows no images, so it is the cream squircle on the dino's red-orange.

## Generation

```sh
bun run generate:icons                    # All targets
bun run generate:icons --target web       # App/browser/PWA
bun run generate:icons --target docs      # Documentation
bun run generate:icons --target desktop   # Native PNG/ICO/ICNS
bun run generate:icons --force            # Ignore the content cache
bun run check:icons                       # Fresh generation, contracts, reproducibility, types
bun test tools/generate/brand/tests
```

Generation is local using pinned RealFaviconGenerator/Sharp and Tauri versions; no hosted generator or credentials are needed. Generated assets and the cache are ignored by Git. Only the two artwork masters, settings, code, tests, and the normal Playwright visual baseline are tracked.

Vite ensures web assets before app dev/build. VitePress ensures docs assets before docs dev/build. Storybook prepares the assets for its stories. Tauri's dev/build hooks prepare native icons before compilation. Direct Cargo commands bypass those hooks: run `bun run generate:icons --target desktop` before `cargo check` or `cargo build` on a fresh checkout. CI's native-contract job does this explicitly. No icon generation runs in the shipped application.

Outputs are owned by `tools/generate/brand/src/config.ts`: `public/brand/`, `packages/docs/public/brand/`, the root ICO/Apple Touch files in each public directory, and `desktop/icons/`. The app's manifest remains in `vite/pwa.ts`; docs intentionally do not receive an installable-app manifest. Web assets never symlink into desktop output.

Preparation fingerprints the artwork, generator code/settings, lockfile and runtime/tool versions, verifies output hashes, and skips unchanged targets. Missing or corrupted outputs regenerate. A cross-process lock serializes concurrent builds; each file is published atomically and the cache is written last. Destination symlinks are rejected. Native ICNS frame ordering is normalized without re-encoding images.

## Review

Use the **Brand/Mark** Storybook stories for main, micro, dark, and monochrome appearances. `tests/e2e/brand/icons.spec.ts` checks the browser assets, app theme selection, and the main mark's visual baseline. Review intentional changes before updating its snapshot. Run at actual 16/24/32 pixel sizes as well as large sizes.

Do not mechanically replace generic pencil/tool icons or historical screenshots. Social artwork, external profile avatars, and Apple Icon Composer layered icons are separate design/export tasks.
