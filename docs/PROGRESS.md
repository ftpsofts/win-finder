# WinFinder — Progress & Anti-Drift Tracker

> **Maintainer Policy:** Re-read [`PRD.md`](./PRD.md) before starting every milestone. Do NOT advance to the next milestone until all items and all 5 Quality Gates for the current milestone pass.

---

## Phase 1 — PRD & Architecture Lock
- [x] Inspect workspace & toolchain
- [x] Create `LICENSE` (Apache-2.0, Copyright 2026 Fintech Point Software Solutions)
- [x] Create `docs/PRD.md` (locked single source of truth)
- [x] Create `docs/ARCHITECTURE.md` (monorepo, `FsProvider`, JSON-RPC, `wf-plugin://`, Tauri v2 caps, Win10/11/Linux chrome)
- [x] Create `docs/THEME_SDK.md` (`theme.json` schema, `--wf-*` tokens, layout flags, animation curves)
- [x] Create `docs/PLUGIN_SDK.md` (`manifest.json` schema, sandbox/CSP, lifecycle hooks, crash recovery)
- [x] Create `docs/PROGRESS.md` (this tracker)
- [ ] User sign-off to begin Phase 2 (M1)

---

## M1 — Workspace, Core Engine & Cross-Platform FS
- [ ] Initialize `npm` workspaces (`package.json`) & Cargo workspace (`Cargo.toml`)
- [ ] Scaffold `packages/shared-types`, `packages/theme-sdk`, `packages/plugin-sdk` (TS types + JSON Schemas + validators)
- [ ] Scaffold `apps/winfinder-core` (Tauri v2 strict — zero v1 `allowlist`, `capabilities/default.json`, React 19 + Vite + Tailwind + Framer Motion + Zustand + `@tanstack/react-virtual`)
- [ ] Implement Rust `FsProvider` trait & `FsError` taxonomy
- [ ] Implement cancellable async directory enumeration (stale-race guard)
- [ ] Implement debounced real-time FS watcher (50–100 ms coalescing)
- [ ] Implement bounded LRU thumbnail cache w/ in-flight deduplication
- [ ] Implement `plugins/linux-fs-fallback` (full POSIX adapter)
- [ ] Implement `plugins/win32-shell-bridge` (Rust sidecar over JSON-RPC stdio / Named Pipe, `#[cfg(windows)]` Win32/COM, clean Linux contract stubs)
- [ ] Implement `SidecarSupervisor` (backoff restart + circuit breaker + heartbeat)
- [ ] Implement `wf-plugin://` Tauri custom protocol with strict path sanitization & CSP headers
- **M1 Quality Gates:**
  - [ ] Gate 1: `cargo check --workspace` & `cargo test --workspace` (0 warnings, 0 errors)
  - [ ] Gate 2: `npm run typecheck`
  - [ ] Gate 3: `npm run test`
  - [ ] Gate 4: `npm run build`
  - [ ] Gate 5: `npm run test:e2e`

---

## M2 — `macos-liquid-finder` Theme & Window Chrome
- [ ] Configure frameless transparent window (`decorations: false`, `transparent: true`)
- [ ] Windows 11 native Mica/Acrylic (`window-vibrancy`, `#[cfg(windows)]`) + Liquid Glass specular CSS
- [ ] Windows 10 translucent fallback (no Acrylic drag-lag), custom resize hit-test borders, Aero Snap, taskbar-safe maximize bounds
- [ ] Ubuntu Linux CSS `backdrop-filter` + rounded corner fallback
- [ ] Build `themes/macos-liquid-finder/` using ONLY public `theme-sdk` contracts
- [ ] Traffic-light window controls (`#FF5F57`, `#FEBC2E`, `#28C840`) w/ hover glyphs & inactive greyed state (strictly inside theme, zero hardcoded colors in core)
- [ ] Dynamic Light / Dark mode
- [ ] Collapsible translucent sidebar (Favorites, Locations, Volumes, Tags)
- [ ] Unified toolbar, clickable Path Bar, Status Bar
- [ ] Draggable multi-tab bar (`Ctrl+T`, `Ctrl+W`, `Ctrl+Tab`, `Ctrl+Shift+Tab`)
- [ ] Verify zero hardcoded macOS styling in `apps/winfinder-core`
- **M2 Quality Gates:**
  - [ ] Gate 1: `cargo check --workspace` & `cargo test --workspace` (0 warnings, 0 errors)
  - [ ] Gate 2: `npm run typecheck`
  - [ ] Gate 3: `npm run test`
  - [ ] Gate 4: `npm run build`
  - [ ] Gate 5: `npm run test:e2e`

---

## M3 — All 4 Virtualized Views & Finder Interactions
- [ ] **Icon View** (`@tanstack/react-virtual`, adjustable size)
- [ ] **List View** (virtualized, sortable columns, inline subfolder disclosure triangles)
- [ ] **Column View** (Miller Columns + Preview Inspector pane)
- [ ] **Gallery View** (large preview stage + virtualized horizontal filmstrip)
- [ ] Verify smooth performance with 50,000+ synthetic items
- [ ] Rubber-band marquee selection & multi-select (`Ctrl` / `Shift`)
- [ ] Spring-loaded folder hover during drag
- [ ] Inline rename (extension-preserving selection)
- [ ] Configurable Keymap Presets (Windows-native default + 1-click macOS toggle)
- **M3 Quality Gates:**
  - [ ] Gate 1: `cargo check --workspace` & `cargo test --workspace` (0 warnings, 0 errors)
  - [ ] Gate 2: `npm run typecheck`
  - [ ] Gate 3: `npm run test`
  - [ ] Gate 4: `npm run build`
  - [ ] Gate 5: `npm run test:e2e`

---

## M4 — Complete File Operations, Quick Look & Context Menus
- [ ] **Quick Look (`Space`):** Floating glass modal w/ spring transition (images, video/audio, PDF, syntax-highlighted code/MD/JSON, metadata fallback)
- [ ] **Context Menus:** Dynamically merge Core + JS Plugins + `win32-shell-bridge` (`IContextMenu`)
- [ ] **Async Transfer Queue:** Copy/move/delete w/ circular progress ring, transfer speed, pause/cancel
- [ ] **Conflict Resolution Modal:** Replace / Skip / Keep Both / Apply to All
- [ ] **Undo/Redo Stack:** `Ctrl+Z` / `Ctrl+Y`
- [ ] **Batch Rename:** Find/Replace, Add Text, Format + sequence counter w/ live preview
- [ ] **Get Info (`Ctrl+I`):** General, permissions/ACL, tags, preview
- [ ] **Color Tags:** Local SQLite/JSON metadata store w/ sidebar filtering
- [ ] **ZIP operations:** Inspect, extract, compress
- [ ] **Graceful UAC / Access-Denied handling**
- [ ] **OS-level Drag-and-Drop** (`tauri-plugin-drag` / OLE `DoDragDrop` contract)
- [ ] **Windows Power Features (`win32-shell-bridge`):**
  - [ ] Hidden & system files toggle (`Ctrl+Shift+.` / `Ctrl+H`)
  - [ ] NTFS attributes, symlinks/junctions
  - [ ] Disk free/total space
  - [ ] Virtual folders (`This PC`, `Recycle Bin`, `Desktop`, `Downloads`, `Documents`, `WSL` `\\wsl$`)
  - [ ] Shell thumbnails (`IShellItemImageFactory`)
  - [ ] Recycle Bin move / restore / empty
  - [ ] Open With / Default App, NTFS ACL summary, native Properties dialog trigger
- **M4 Quality Gates:**
  - [ ] Gate 1: `cargo check --workspace` & `cargo test --workspace` (0 warnings, 0 errors)
  - [ ] Gate 2: `npm run typecheck`
  - [ ] Gate 3: `npm run test`
  - [ ] Gate 4: `npm run build`
  - [ ] Gate 5: `npm run test:e2e`

---

## M5 — Extensibility Proof, Polish & CI
- [ ] `plugins/sample-hello-plugin` (custom context menu action + custom Quick Look previewer)
- [ ] `themes/minimal-test-theme` (right-aligned window controls + contrasting tokens, proving zero core coupling)
- [ ] Broken-plugin resilience verification (Error Boundary isolation)
- [ ] Tasteful **About / Credits / Sponsor** modal (Fintech Point Software Solutions, Apache-2.0, GitHub + Forgejo `git.ftpsofts.com`, copyable diagnostics)
- [ ] `.github/workflows/ci.yml` (Windows + Ubuntu matrix)
- [ ] `.forgejo/workflows/ci.yml` (Windows + Ubuntu matrix)
- [ ] Portfolio-grade `README.md` (architecture diagram, SDK quickstart, credits, sponsor/contact links)
- **M5 Quality Gates:**
  - [ ] Gate 1: `cargo check --workspace` & `cargo test --workspace` (0 warnings, 0 errors)
  - [ ] Gate 2: `npm run typecheck`
  - [ ] Gate 3: `npm run test`
  - [ ] Gate 4: `npm run build`
  - [ ] Gate 5: `npm run test:e2e`
