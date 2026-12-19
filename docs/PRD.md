# WinFinder — Product Requirements Document (PRD)

> **Status:** LOCKED (Phase 1 — Immutable Single Source of Truth)  
> **Product:** WinFinder  
> **Publisher:** Fintech Point Software Solutions  
> **License:** Apache-2.0  
> **Repositories:** GitHub & Git FTP Softs (`git.ftpsofts.com`)  
> **Target Platforms:** Windows 11 (primary), Windows 10 (full parity w/ translucency fallback), Ubuntu Linux (full POSIX dev/CI parity)

---

## 1. Mission & Product Vision

**WinFinder** is a production-grade, open-source Windows File Manager replacement delivering complete Windows filesystem power (visible, hidden, system, NTFS, and shell features) inside a **60–120fps macOS Tahoe (Liquid Glass) Finder experience**.

WinFinder is architected on two strict decoupling invariants:
1. **The entire UI is delivered as a swappable Theme.** `apps/winfinder-core` contains zero hardcoded macOS colors, traffic-light SVGs, border radii, or Finder-specific animation curves. All visual styling and layout behavior originate from the active `theme.json` + `--wf-*` CSS tokens.
2. **Windows OS Shell integration is delivered as a decoupled Core Plugin.** `plugins/win32-shell-bridge` runs as an isolated native Rust sidecar over JSON-RPC (stdio / Windows Named Pipe). On Ubuntu Linux, `plugins/linux-fs-fallback` provides complete POSIX parity.

---

## 2. Non-Negotiable Engineering Guardrails

1. **Zero-Stub Rule:** No `// TODO`, `unimplemented!()`, `todo!()`, fake hardcoded file arrays, or silent no-op handlers in production code.
2. **Tauri v2 Strictness:** Exclusively Tauri `2.x`. Zero Tauri v1 `allowlist` keys in `tauri.conf.json`. All permissions live in `src-tauri/capabilities/default.json` and Tauri v2 plugins.
3. **Windows + Linux Compilation Parity:** All Windows-only crates (`windows`, `window-vibrancy`, etc.) MUST sit strictly under `[target.'cfg(windows)'.dependencies]` and be gated with `#[cfg(windows)]`. `cargo check --workspace` and `cargo test --workspace` MUST pass on Ubuntu Linux with 0 errors and 0 warnings.
4. **Zero Hardcoded Theme in Core:** Layout flags (`controlsPosition`, `toolbarStyle`, `windowCornerRadius`, `backdropBlur`, `animationPreset`) and visual tokens come exclusively from `theme-sdk` contracts.
5. **Git Safety:** Never modify git remotes or push automatically. Dual-remote management (GitHub & Git FTP Softs `git.ftpsofts.com`) belongs strictly to the maintainer.
6. **Anti-Drift Protocol:** Re-read this PRD before each milestone. Update `docs/PROGRESS.md` only after all Quality Gates for the current milestone pass.

---

## 3. Complete Feature Matrix

| Category | Feature | Win11 | Win10 | Ubuntu Linux | Milestone |
|---|---|---:|---:|---:|---|
| **Core FS** | Async directory enumeration with cancellation (stale-race guard) | Yes | Yes | Yes | M1 |
| **Core FS** | Debounced real-time FS watcher (50–100ms batching) | Yes | Yes | Yes | M1 |
| **Core FS** | LRU thumbnail cache (memory + invalidation on mtime/size) | Yes | Yes | Yes | M1 |
| **Core FS** | Hidden & system file toggle (`Ctrl+Shift+.` / `Ctrl+H`) | Yes | Yes | Yes (dotfiles) | M1 / M4 |
| **Core FS** | Symlinks & NTFS junctions inspection and safe traversal | Yes | Yes | Yes (symlinks) | M1 / M4 |
| **Core FS** | Volume enumeration with disk free/total space | Yes | Yes | Yes | M1 / M4 |
| **Chrome & Theme** | Frameless transparent window (`decorations: false`, `transparent: true`) | Yes | Yes | Yes | M2 |
| **Chrome & Theme** | Native translucency / glass backdrop | Mica/Acrylic + CSS | Translucent CSS (no Acrylic drag-lag) | CSS `backdrop-filter` | M2 |
| **Chrome & Theme** | Custom resize hit-test borders, Aero Snap, taskbar-safe maximize | Yes | Yes | Standard WM | M2 |
| **Chrome & Theme** | Live theme hot-swap (`macos-liquid-finder` ↔ `minimal-test-theme`) | Yes | Yes | Yes | M2 / M5 |
| **Chrome & Theme** | Dynamic Light / Dark mode (follows OS or user override) | Yes | Yes | Yes | M2 |
| **Chrome & Theme** | Traffic-light window controls (left or right per theme) w/ hover glyphs & inactive state | Yes | Yes | Yes | M2 |
| **Navigation** | Collapsible translucent sidebar (Favorites, Locations, Volumes, Tags) | Yes | Yes | Yes | M2 |
| **Navigation** | Unified toolbar (back/forward, view switcher, search, sort, share/info, hidden toggle) | Yes | Yes | Yes | M2 |
| **Navigation** | Clickable breadcrumb Path Bar + editable path entry (`Ctrl+L`) | Yes | Yes | Yes | M2 |
| **Navigation** | Status Bar (item count, selected count/size, free disk space) | Yes | Yes | Yes | M2 |
| **Navigation** | Draggable multi-tab bar (`Ctrl+T`, `Ctrl+W`, `Ctrl+Tab`, `Ctrl+Shift+Tab`) | Yes | Yes | Yes | M2 |
| **Views** | **Icon View** (virtualized grid, adjustable icon size) | Yes | Yes | Yes | M3 |
| **Views** | **List View** (virtualized rows, sortable columns, inline subfolder disclosure triangles) | Yes | Yes | Yes | M3 |
| **Views** | **Column View** (Miller Columns + Preview Inspector pane) | Yes | Yes | Yes | M3 |
| **Views** | **Gallery View** (large preview stage + virtualized horizontal filmstrip) | Yes | Yes | Yes | M3 |
| **Interactions** | Rubber-band marquee selection, multi-select (`Ctrl`/`Shift`), type-ahead | Yes | Yes | Yes | M3 |
| **Interactions** | Spring-loaded folder hover during drag | Yes | Yes | Yes | M3 |
| **Interactions** | Inline rename with extension-preserving selection | Yes | Yes | Yes | M3 |
| **Interactions** | Configurable Keymap Presets (Windows-native default + 1-click macOS toggle) | Yes | Yes | Yes | M3 |
| **Quick Look** | Floating glass modal (`Space`): Images, Video/Audio, PDF, Syntax-highlighted Code/MD/JSON, Metadata fallback | Yes | Yes | Yes | M4 |
| **Quick Look** | Custom plugin Quick Look previewer override | Yes | Yes | Yes | M4 / M5 |
| **Context Menus** | Dynamic merge: Core + JS Plugins + `win32-shell-bridge` (`IContextMenu`) | Yes | Yes | Core + Plugins | M4 |
| **File Engine** | Async Transfer Queue (copy/move/delete, circular progress ring, speed, ETA, pause/cancel) | Yes | Yes | Yes | M4 |
| **File Engine** | Conflict Resolution Modal (Replace / Skip / Keep Both / Apply to All) | Yes | Yes | Yes | M4 |
| **File Engine** | Undo / Redo stack (`Ctrl+Z` / `Ctrl+Y`) for create/rename/move/copy/trash | Yes | Yes | Yes | M4 |
| **File Engine** | Batch Rename (Find/Replace, Add Text, Format + Sequence Counter, live preview) | Yes | Yes | Yes | M4 |
| **File Engine** | Get Info (`Ctrl+I`) inspector modal/panel (general, permissions/ACL, tags, preview) | Yes | Yes | Yes | M4 |
| **File Engine** | Color Tags (local SQLite/JSON metadata store, sidebar filter) | Yes | Yes | Yes | M4 |
| **File Engine** | ZIP inspect, extract, and compress | Yes | Yes | Yes | M4 |
| **File Engine** | Graceful UAC / Access-Denied error UX (retry, skip, open info, clear diagnostics) | Yes | Yes | Permission UX | M4 |
| **File Engine** | OS-level Drag-and-Drop (`tauri-plugin-drag` / OLE `DoDragDrop` contract) | Yes | Yes | XDG/GTK drag contract | M4 |
| **Win Shell** | Virtual folders: `This PC`, `Recycle Bin`, `Desktop`, `Downloads`, `Documents`, `WSL` (`\\wsl$`) | Yes | Yes | XDG equivalents | M4 |
| **Win Shell** | Shell thumbnails (`IShellItemImageFactory`) | Yes | Yes | Image/PDF/fallback | M4 |
| **Win Shell** | Recycle Bin move / restore / empty | Yes | Yes | Freedesktop Trash contract | M4 |
| **Win Shell** | Open With / Default App & native Properties dialog trigger | Yes | Yes | `xdg-open` fallback | M4 |
| **Win Shell** | NTFS attributes (`R/H/S/A/C/E/Reparse`) & NTFS ACL summary | Yes | Yes | POSIX mode/owner | M4 |
| **Extensibility** | JS/TS UI plugins via `wf-plugin://` w/ React Error Boundary isolation | Yes | Yes | Yes | M1 / M5 |
| **Extensibility** | Native sidecar `.exe` plugins w/ crash recovery & circuit breaker | Yes | Yes | Yes (ELF) | M1 / M5 |
| **Quality** | `sample-hello-plugin` + `minimal-test-theme` + dual CI (GitHub + Git FTP Softs) | Yes | Yes | Yes | M5 |

---

## 4. Keymap Presets

Users can toggle presets in 1 click from Settings or the Command/View menu. Both presets persist locally.

| Action | Windows-Native Preset (Default) | macOS Finder Preset |
|---|---|---|
| Open selected item / enter folder | `Enter` | `Ctrl+O` / `Meta+O` / `Ctrl+Down` |
| Rename selected item | `F2` | `Enter` |
| Parent folder | `Alt+Up` / `Backspace` | `Ctrl+Up` / `Meta+Up` |
| Back / Forward | `Alt+Left` / `Alt+Right` | `Ctrl+[` / `Ctrl+]` |
| New Tab | `Ctrl+T` | `Ctrl+T` / `Meta+T` |
| Close Tab | `Ctrl+W` | `Ctrl+W` / `Meta+W` |
| Next / Previous Tab | `Ctrl+Tab` / `Ctrl+Shift+Tab` | `Ctrl+Tab` / `Ctrl+Shift+Tab` |
| New Folder | `Ctrl+Shift+N` | `Ctrl+Shift+N` / `Meta+Shift+N` |
| Quick Look | `Space` | `Space` |
| Get Info | `Ctrl+I` / `Alt+Enter` | `Ctrl+I` / `Meta+I` |
| Toggle Hidden & System Files | `Ctrl+H` / `Ctrl+Shift+.` | `Ctrl+Shift+.` / `Ctrl+H` |
| Switch View (Icon / List / Column / Gallery) | `Ctrl+1` / `Ctrl+2` / `Ctrl+3` / `Ctrl+4` | `Ctrl+1` / `Ctrl+2` / `Ctrl+3` / `Ctrl+4` |
| Focus Path Bar | `Ctrl+L` / `Alt+D` | `Ctrl+Shift+G` / `Ctrl+L` |
| Focus Search | `Ctrl+F` | `Ctrl+F` / `Meta+F` |
| Select All | `Ctrl+A` | `Ctrl+A` / `Meta+A` |
| Copy / Cut / Paste | `Ctrl+C` / `Ctrl+X` / `Ctrl+V` | `Ctrl+C` / `Ctrl+X` / `Ctrl+V` |
| Move to Trash / Recycle Bin | `Delete` | `Ctrl+Backspace` / `Delete` |
| Permanent Delete | `Shift+Delete` | `Shift+Delete` |
| Undo / Redo | `Ctrl+Z` / `Ctrl+Y` | `Ctrl+Z` / `Ctrl+Shift+Z` |
| Close Modal / Cancel Rename / Clear Selection | `Escape` | `Escape` |

> **Accessibility Note:** When focus is inside `<input>`, `<textarea>`, or `[contenteditable]`, single-key shortcuts (`Space`, `Enter`, `Backspace`, `Delete`, `F2`) MUST yield to native text editing.

---

## 5. Platform Parity Rules (Windows 11, Windows 10, Ubuntu Linux)

### 5.1 Windows 11 (Primary Production Target)
- Native Mica or Acrylic window backdrop via `window-vibrancy` paired with theme Liquid Glass specular borders & overlays.
- Rounded window corners coordinated with DWM (`DWMWA_WINDOW_CORNER_PREFERENCE` where appropriate) and theme `--wf-window-radius`.
- Full `win32-shell-bridge` sidecar: `IShellItemImageFactory`, `IContextMenu`, Recycle Bin (`SHFileOperationW` / `IFileOperation`), `IShellLink`, NTFS attributes & ACLs, Properties dialog (`ShellExecuteExW` `"properties"`), `\\wsl$` enumeration, OLE drag-and-drop contract.

### 5.2 Windows 10 (First-Class Parity)
- Clean translucent fallback background (avoids known Win10 Acrylic window-drag lag / stutter bug).
- Custom edge/corner resize hit-testing, native Aero Snap (`WM_NCHITTEST` returning `HTCAPTION` / `HTMAXBUTTON` / resize edges), and taskbar-safe maximize bounds (respects monitor work area, never covers auto-hide or docked taskbar).
- Same full `win32-shell-bridge` shell feature set as Windows 11.

### 5.3 Ubuntu Linux (Full Dev, CI & POSIX Parity)
- Transparent frameless window with CSS `backdrop-filter` glass fallback and CSS rounded corners.
- `plugins/linux-fs-fallback` provides full POSIX `FsProvider`: dotfiles hidden toggle, symlink resolution & loop guard, permissions/owner display, `statvfs` disk free/total space, XDG standard folders (`Desktop`, `Downloads`, `Documents`, `Home`), Freedesktop Trash specification support where writable, and `xdg-open` launch.
- `plugins/win32-shell-bridge` compiles cleanly on Linux with `#[cfg(not(windows))]` contract stubs returning explicit `NotSupportedOnPlatform` JSON-RPC errors (never panics or silent no-ops), enabling protocol and crash-recovery tests in Ubuntu CI.

---

## 6. Performance Budgets

| Metric | Budget | Measurement Method |
|---|---|---|
| Frame rate during scroll, resize, drag, marquee | 60 fps sustained (120 fps capable on high-Hz) | Browser Performance / Playwright frame timing |
| Cold start to interactive window | < 1,200 ms (release build) | Launch-to-first-paint timer |
| Idle memory footprint (single tab, ~100 items) | < 180 MB total (WebView2 + Rust core + sidecar) | OS process tree measurement |
| Directory enumeration (1,000 items, local SSD) | < 50 ms IPC round-trip | Rust benchmark / integration test |
| Virtualized rendering (50,000 synthetic items) | < 16 ms scroll frame budget; DOM node count < 250 | Vitest + Playwright 50k stress test |
| Stale folder navigation cancellation | Previous enumeration aborted; zero out-of-order UI writes | Race-condition unit test + rapid-click E2E |
| FS watcher debounce window | 50–100 ms coalesced event batches | Rust temp-dir burst write test |
| Quick Look open latency (text / image) | < 120 ms from `Space` keypress | Playwright / React timing |
| Theme hot-swap latency | < 80 ms, zero window reload, zero state loss | Playwright theme-swap E2E |
| Sidecar crash recovery | Backoff restart within 250 ms → 4,000 ms; circuit breaker trips cleanly after 5 failures in 30 s | Rust sidecar supervisor test |

---

## 7. About / Credits / Sponsor Modal

WinFinder includes a tasteful, theme-styled **About WinFinder** modal accessible from the toolbar menu, application menu, and Help command:

- **Header:** WinFinder wordmark, application icon (supplied by theme or neutral monochrome fallback in core), current semantic version, commit/channel badge, and copyright notice: **© 2026 Fintech Point Software Solutions**.
- **License & Source Links:** Apache-2.0 badge + clickable external links to the dual-hosted repositories:
  - GitHub repository (`https://github.com/ftpsofts/win-finder` — configurable via build metadata)
  - Git FTP Softs (`https://git.ftpsofts.com/ftpsofts/win-finder`)
- **System & Diagnostics:** Copyable runtime summary (App Version, Tauri Version, OS/Arch, Active Theme ID & Version, Active Shell Provider, Loaded Plugins count) for one-click bug reporting.
- **Credits & Open Source:** Clean scrollable list attributing core open-source dependencies (Tauri, React, Rust/Tokio, `@tanstack/react-virtual`, Framer Motion, Zustand, Tailwind CSS) and community contributors.
- **Sponsor / Contact:** Tasteful, non-intrusive card with Fintech Point Software Solutions branding, optional Sponsor link, website (`ftpsofts.com`), and issue tracker link. No ads, no nag popups, no telemetry.

---

## 8. Milestone Acceptance Criteria & Quality Gates

Every milestone (M1–M5) MUST pass all 5 Quality Gates before advancing:

1. `cargo check --workspace` and `cargo test --workspace` — 0 warnings, 0 errors.
2. `npm run typecheck` — strict TypeScript (`strict: true`) clean across all workspaces.
3. `npm run test` — Vitest unit & integration tests passing.
4. `npm run build` — clean production Vite bundle.
5. `npm run test:e2e` — Playwright E2E passing against Vite + IPC test bridge (headless Linux & Windows compatible).

### Milestone Summary
- **M1 — Workspace, Core Engine & Cross-Platform FS:** Monorepo initialized, `FsProvider` trait, cancellable enumeration, debounced watcher, LRU thumbnail cache, `linux-fs-fallback`, `win32-shell-bridge` sidecar + JSON-RPC protocol, `theme-sdk`, `plugin-sdk`, `shared-types`, `wf-plugin://` protocol with strict path sanitization.
- **M2 — `macos-liquid-finder` Theme & Window Chrome:** Frameless transparent window (Win11 Mica/Acrylic, Win10 drag-safe translucent + resize/Snap/taskbar bounds, Linux CSS backdrop), `themes/macos-liquid-finder` built purely on `theme-sdk`, left traffic lights w/ hover glyphs & inactive state, light/dark mode, collapsible sidebar, unified toolbar, clickable Path Bar, Status Bar, draggable Tabs.
- **M3 — All 4 Virtualized Views & Finder Interactions:** Icon, List (sortable + inline disclosure triangles), Column (Miller Columns + Preview Inspector), Gallery (stage + horizontal filmstrip) via `@tanstack/react-virtual` verified at 50k items; marquee selection, spring-loaded folder hover, inline rename, Windows/macOS keymap presets.
- **M4 — Complete File Operations, Quick Look & Context Menus:** Quick Look (`Space`), merged context menus (Core + JS Plugin + `IContextMenu`), Async Transfer Queue, Conflict Modal, Undo/Redo, Batch Rename, Get Info, Color Tags, ZIP ops, UAC/Access-Denied UX, OS drag-and-drop, full Windows power features.
- **M5 — Extensibility Proof, Polish & CI:** `sample-hello-plugin`, `minimal-test-theme` (right-aligned controls + contrasting tokens), `.github/workflows/ci.yml`, `.forgejo/workflows/ci.yml`, portfolio-grade `README.md`, About/Credits/Sponsor modal complete.

---

## 9. Out of Scope (v1.0)
- Built-in FTP/SFTP/Cloud Drive (Google Drive, OneDrive API) network sync clients (candidates for third-party plugins in v1.1+).
- Full hex editor or binary diff viewer in Quick Look.
- Windows Shell namespace extensions hosted in-process inside `explorer.exe` (WinFinder is a standalone replacement shell window).
- Telemetry, analytics, cloud accounts, or forced auto-updates.
