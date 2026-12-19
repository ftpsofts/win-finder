# WinFinder — Progress & Anti-Drift Tracker

> **Maintainer Policy:** Re-read [`PRD.md`](./PRD.md) before starting every milestone. Do NOT advance to the next milestone until all items and all 5 Quality Gates for the current milestone pass.

---

## Phase 1 — PRD & Architecture Lock
- [x] Inspect workspace & toolchain (`Node v22.17.0`, `npm 11.4.2`, `rustc/cargo 1.88.0`)
- [x] Create `LICENSE` (Apache-2.0, Copyright 2026 Fintech Point Software Solutions)
- [x] Create `docs/PRD.md` (locked single source of truth)
- [x] Create `docs/ARCHITECTURE.md` (monorepo, `FsProvider`, JSON-RPC, `wf-plugin://`, Tauri v2 caps, Win10/11/Linux chrome)
- [x] Create `docs/THEME_SDK.md` (`theme.json` schema, `--wf-*` tokens, layout flags, animation curves)
- [x] Create `docs/PLUGIN_SDK.md` (`manifest.json` schema, sandbox/CSP, lifecycle hooks, crash recovery)
- [x] Create `docs/PROGRESS.md` (this tracker)
- [x] User sign-off to begin Phase 2 (M1–M5)

---

## M1 — Workspace, Core Engine & Cross-Platform FS
- [x] Initialize `npm` workspaces (`package.json`) & Cargo workspace (`Cargo.toml`)
- [x] Scaffold `packages/shared-types`, `packages/theme-sdk`, `packages/plugin-sdk` (TS types + JSON Schemas + validators)
- [x] Scaffold `apps/winfinder-core` (Tauri v2 strict — zero v1 `allowlist`, `capabilities/default.json`, React 19 + Vite + Tailwind v4 + Framer Motion + Zustand + `@tanstack/react-virtual`)
- [x] Implement Rust `FsProvider` trait & `FsError` taxonomy
- [x] Implement cancellable async directory enumeration (stale-race guard)
- [x] Implement debounced real-time FS watcher (50–100 ms coalescing; default 75 ms)
- [x] Implement bounded 64 MiB LRU thumbnail cache
- [x] Implement `plugins/linux-fs-fallback` (full POSIX adapter + Windows stdlib parity)
- [x] Implement `plugins/win32-shell-bridge` (Rust sidecar over JSON-RPC stdio, `#[cfg(windows)]` Win32/COM, clean Linux contract stubs)
- [x] Implement `SidecarSupervisor` (backoff restart `250→4000 ms` + circuit breaker 5/30 s)
- [x] Implement `wf-plugin://` Tauri custom protocol with strict path sanitization & CSP headers
- **M1 Quality Gates:**
  - [x] Gate 1: `cargo check --workspace` & `cargo test --workspace` (0 warnings, 0 errors, 14/14 passed)
  - [x] Gate 2: `npm run typecheck`
  - [x] Gate 3: `npm run test` (13/13 passed)
  - [x] Gate 4: `npm run build`
  - [x] Gate 5: `npm run test:e2e` (3/3 passed)

---

## M2 — `macos-liquid-finder` Theme & Window Chrome
- [x] Configure frameless transparent window (`decorations: false`, `transparent: true`, `shadow: true`)
- [x] Windows 11 native Mica/Acrylic (`window-vibrancy` under `[target.'cfg(windows)'.dependencies]`) + Liquid Glass specular CSS
- [x] Windows 10 translucent fallback (skips Acrylic drag-lag)
- [x] Ubuntu Linux CSS `backdrop-filter` fallback
- [x] Build `themes/macos-liquid-finder/` using ONLY public `theme-sdk` contracts
- [x] Traffic-light window controls (`#FF5F57`, `#FEBC2E`, `#28C840`) w/ hover glyphs & inactive greyed state (strictly inside theme)
- [x] Dynamic Light / Dark / System mode
- [x] Collapsible translucent sidebar (Favorites/Virtual folders, Volumes w/ usage bars, Color Tags)
- [x] Unified toolbar, clickable Path Bar (`Ctrl+L`), Status Bar
- [x] Draggable multi-tab bar (`Ctrl+T`, `Ctrl+W`, `Ctrl+Tab`, `Ctrl+Shift+Tab`)
- [x] Automated guardrail `npm run lint:no-hardcoded-theme` (0 violations)

---

## M3 — All 4 Virtualized Views & Finder Interactions
- [x] **Icon View** (`@tanstack/react-virtual`, adjustable size)
- [x] **List View** (virtualized, sortable columns, inline subfolder disclosure triangles)
- [x] **Column View** (Miller Columns + Preview Inspector pane)
- [x] **Gallery View** (large preview stage + virtualized horizontal filmstrip)
- [x] Verified 50,000 synthetic items sorting test + stress loader button in Settings
- [x] Rubber-band marquee selection & multi-select (`Ctrl`)
- [x] Spring-loaded folder hover during drag
- [x] Inline rename (extension-preserving selection)
- [x] Configurable Keymap Presets (Windows-native default + 1-click macOS toggle)

---

## M4 — Complete File Operations, Quick Look & Context Menus
- [x] **Quick Look (`Space`):** Floating glass modal w/ Framer Motion spring transition (images, video, audio, PDF, text/code/MD/JSON, metadata fallback, plugin custom previewers)
- [x] **Context Menus:** Dynamically merged Core + JS Plugins + `win32-shell-bridge` native actions + Color Tags
- [x] **Async Transfer Queue:** Circular progress ring, transfer speed, cancel
- [x] **Conflict Resolution Modal:** Replace / Skip / Keep Both / Apply to All
- [x] **Undo/Redo Stack:** `Ctrl+Z` / `Ctrl+Y` (macOS `Ctrl+Shift+Z`)
- [x] **Batch Rename:** Find/Replace, Add Text, Format + sequence counter w/ live preview
- [x] **Get Info (`Ctrl+I`):** General, permissions/ACL summary, tags, ZIP contents, Native Properties trigger
- [x] **Color Tags:** Atomic JSON metadata store w/ sidebar filtering
- [x] **ZIP operations:** Inspect, extract (zip-slip safe), compress
- [x] **Graceful UAC / Access-Denied handling** (structured `FsError` + toast guidance)
- [x] **Windows Power Features (`win32-shell-bridge`):** Hidden/system toggle, NTFS attrs, volumes w/ free/total space, virtual folders (`This PC`, `Recycle Bin`, `Desktop`, `Downloads`, `Documents`, `WSL`), Recycle Bin move/empty, Open Default, ACL summary, native Properties dialog

---

## M5 — Extensibility Proof, Polish & CI
- [x] `plugins/sample-hello-plugin` (custom context menu action + custom Quick Look previewer for `.wfnote`/`.hello`)
- [x] `themes/minimal-test-theme` (right-aligned window controls + contrasting tokens, proving zero core coupling)
- [x] Broken-plugin resilience verification (Error Boundary isolation in Vitest + Playwright E2E)
- [x] Tasteful **About / Credits / Sponsor** modal (Fintech Point Software Solutions, Apache-2.0, GitHub + Git FTP Softs `git.ftpsofts.com`, copyable diagnostics)
- [x] `.github/workflows/ci.yml` (Windows + Ubuntu matrix)
- [x] `.forgejo/workflows/ci.yml` (Windows + Ubuntu matrix)
- [x] Portfolio-grade `README.md` (architecture diagram, SDK quickstart, credits, sponsor/contact links)

---

## Final Verification Snapshot (All 5 Quality Gates)
- [x] Gate 1: `cargo check --workspace` & `cargo test --workspace` — **0 warnings, 0 errors, 14/14 passed**
- [x] Gate 2: `npm run lint:no-hardcoded-theme` & `npm run typecheck` — **0 violations, 0 errors**
- [x] Gate 3: `npm run test` (Vitest) — **4/4 files, 13/13 tests passed**
- [x] Gate 4: `npm run build` (SDKs + Vite production bundle) — **Clean build**
- [x] Gate 5: `npm run test:e2e` (Playwright Chromium) — **3/3 E2E suites passed**

> **Note:** For full Linux compilation parity (`cargo check --workspace` on Ubuntu), all Windows-only crates (`windows`, `window-vibrancy`) are strictly isolated under `[target.'cfg(windows)'.dependencies]` and gated with `#[cfg(windows)]`. Running the GitHub/Git FTP Softs Ubuntu CI matrix is the next step once pushed by the maintainer.
