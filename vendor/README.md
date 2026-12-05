# Vendored Rust crates

Third-party Rust sources Onnich builds into its HTML engine's WebAssembly module, kept in this
repository so a build needs no other Git repository. Each folder keeps its project's license files.
Nothing here is Onnich's own code: change it only to move to a newer revision.

| Folder | Project | Taken from | License |
| --- | --- | --- | --- |
| `taffy/` | [Taffy](https://github.com/DioxusLabs/taffy), the flexbox, grid and block layout library by the Taffy authors and Visly Inc. | [open-pencil/taffy](https://github.com/open-pencil/taffy), branch `openpencil/taffy`, at `e20c1cf14fe0df3172f295784e623702084be030` | MIT (`taffy/LICENSE`) |
| `blitz/` | [Blitz](https://github.com/DioxusLabs/blitz), the HTML and CSS engine by DioxusLabs | [open-pencil/blitz](https://github.com/open-pencil/blitz), branch `openpencil/blitz`, at `84da6715832992a43cf2b44d4477b4ebf2cf3f78` | MIT OR Apache-2.0 (`blitz/LICENSE-MIT`, `blitz/LICENSE-APACHE`) |

Both come from forks of DioxusLabs' repositories, not from DioxusLabs' own: open-pencil/taffy is a
fork of DioxusLabs/taffy and open-pencil/blitz a fork of DioxusLabs/blitz. Each revision is
DioxusLabs' code with that fork's patches, which the fork's `OPENPENCIL.md` at the revision lists:
pull requests that had not merged upstream when they were taken (Taffy: DioxusLabs/taffy#1380, CSS
table layout, #1361, requested baselines, and #1081, aspect-ratio transfer for growing flex items;
Blitz: DioxusLabs/blitz#1370, tables on Taffy's table layout, #1279, atomic inline baselines, #1563,
relative `@import` without a base URL, #1396, the table `border` attribute, and part of #799,
`:focus-visible`), and the fork's own fixes (Taffy: aspect-ratio sizing of growing flex items
beyond #1081; Blitz: the styles of lazily cascaded pseudo-elements such as `::placeholder`, and
documentation fixes). The license files are the forks' own, as at those revisions.

What was taken, unchanged, from each revision:

- `taffy/`: the files Taffy's crate package carries (`src/`, `examples/`, `Cargo.toml`,
  `README.md`), its `LICENSE`, and `benches/dummy_benchmark.rs`, which its manifest names. Its tests,
  fixtures and scripts are left out.
- `blitz/`: the crates `packages/blitz-dom`, `blitz-html`, `blitz-traits`, `debug_timer` and
  `stylo_taffy`, and `README.md`, `LICENSE-MIT` and `LICENSE-APACHE`.

One file is changed: `blitz/Cargo.toml` is Blitz's workspace manifest up to its profiles, with
`members` cut to the five crates and `taffy` taken from `../taffy` instead of Git, so Blitz and
Onnich's auto layout share one Taffy. The root `Cargo.toml` excludes `vendor/` from the
workspace; `packages/html-engine/crate/Cargo.toml` depends on the crates by path.

To move to a newer revision, replace a folder with the same files from the fork's revision, keep
its license files, and run `bun packages/html-engine/scripts/wasm.ts`.
