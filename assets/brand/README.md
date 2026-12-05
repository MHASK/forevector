# Onnich brand sources

The mark is three shapes: a fully rounded bar (the pill), a dot beside its top, and a play triangle
under the dot, all turned 13.5° counter-clockwise together. It draws in `currentColor`, so it takes
the color of the text around it; the app icon is the mark in ink on a sand squircle.

- `mark.svg` is the master on a 48 grid: the pill 16 × 42, the dot r 6 at (+17.5, −12) from the
  pill's centre, the triangle's corners at (+11.5, −5), (+32.5, +5) and (+11.5, +19), each rounded
  r 3, padded about 3 on every side. It is used from 20px up.
- `mark-micro.svg` is the 16px hinted master for 16–18px: the pill 5 wide, the gaps 1.5px, the dot
  r 2.25 and the triangle's corners r 0.5, so the three shapes stay apart.
- Both are plain shapes (a rotated rounded rectangle, a circle and a path of lines and cubic
  fillets) with no colors of their own. The interface draws them inline through the `fv` icon
  collection (`<icon-fv-brand-mark />`, `vite/icons.ts`); `src/components/brand/BrandMark.vue`
  picks one.

Edit these SVGs, not generated files. Colors, margins and sizes live in
`tools/generate/brand/src/config.ts`:

- Sand `#CCA694` and ink `#141110` are the interface's accent and the color on it
  (`--color-accent` and `--color-on-accent` in `src/theme/aura.css`). Generated marks are ink for
  light interfaces, `#EAE8E6` (the dark text color) for dark ones, and flat `#1E1E1E` / white for
  monochrome.
- App icon, PWA and favicon: the sand squircle (a superellipse, n = 5) fills the image, transparent
  outside it. The mark's 48 box is 59% of the tile and sits 1.5 of 48 right of centre, since the
  pill carries its weight on the left; the favicon uses the micro master at 74%.
- Desktop (macOS, Windows, Linux): the tile on the macOS grid, 824px on 1024 with a soft shadow.
  Frames of 32px and under (the 32px PNG, ICO 16/24/32, ICNS 16 and 32 and 16@2x) are drawn from
  the micro master.
- Apple Touch and maskable PWA: opaque sand squares the platform crops; in the maskable icon the
  mark shrinks to 80% to stay in the safe circle. The monochrome PWA icon is the white mark alone.
- BIMI (`brand/bimi.svg`, the logo mail apps show beside the domain's messages): SVG Tiny
  Portable/Secure, the mark's own shapes on a sand square.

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
