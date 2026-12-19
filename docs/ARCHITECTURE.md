# WinFinder — System Architecture

> **Status:** LOCKED (Phase 1)  
> **Companion Documents:** [`PRD.md`](./PRD.md) · [`THEME_SDK.md`](./THEME_SDK.md) · [`PLUGIN_SDK.md`](./PLUGIN_SDK.md)

---

## 1. Monorepo Layout

```text
winfinder/
├── apps/
│   └── winfinder-core/              # Minimal Tauri v2 shell + Rust Core + React Host (ZERO hardcoded macOS styles)
│       ├── src/                     # React 19 + TS host UI, Zustand stores, virtualized view shells, IPC bridge
│       ├── src-tauri/               # Tauri v2 Rust backend, commands, capabilities, wf-plugin:// protocol
│       ├── index.html
│       ├── package.json
│       └── vite.config.ts
├── packages/
│   ├── theme-sdk/                   # TS types, JSON Schema, validator & CSS token loader for themes
│   ├── plugin-sdk/                  # TS types, JSON Schema, manifest validator & JSON-RPC protocol types
│   └── shared-types/                # Strict DTOs shared across Rust (mirror), plugins, themes & UI
├── themes/
│   ├── macos-liquid-finder/         # Default macOS Tahoe Liquid Glass theme (uses ONLY public theme-sdk)
│   └── minimal-test-theme/          # Secondary theme (right-aligned controls, contrasting tokens)
├── plugins/
│   ├── win32-shell-bridge/          # Core Native Plugin: Rust sidecar (.exe) over JSON-RPC stdio / Named Pipe
│   ├── linux-fs-fallback/           # Native Rust POSIX adapter library for full Ubuntu dev/CI parity
│   └── sample-hello-plugin/         # Reference JS/TS UI plugin (context menu + Quick Look previewer)
├── docs/                            # PRD.md, ARCHITECTURE.md, THEME_SDK.md, PLUGIN_SDK.md, PROGRESS.md
├── .github/workflows/ci.yml         # GitHub Actions (Windows + Ubuntu matrix)
├── .forgejo/workflows/ci.yml        # Git FTP Softs Actions (git.ftpsofts.com, Windows + Ubuntu matrix)
├── Cargo.toml                       # Rust workspace root
├── package.json                     # npm workspaces root (strictly npm, no yarn/pnpm lockfiles)
├── LICENSE                          # Apache-2.0
└── README.md
```

---

## 2. High-Level System Diagram

```mermaid
flowchart TD
    subgraph UI["React 19 Host (apps/winfinder-core)"]
        Host["Core Host Shell (Zero Hardcoded Theme)"]
        Theme["Active Theme (theme.json + --wf-* CSS)"]
        Views["Virtualized Views (Icon / List / Column / Gallery)"]
        QModal["Quick Look & Context Menus"]
        JSPlugins["JS/TS Plugins (wf-plugin:// + ErrorBoundary)"]
    end

    subgraph Tauri["Tauri v2 Backend (src-tauri)"]
        Cmds["Tauri IPC Commands (capabilities/default.json)"]
        Protocol["wf-plugin:// Custom Protocol (Path-Sanitized)"]
        Engine["Core Engine: Enumerator, Watcher, Transfer Queue, Thumb LRU, Undo/Redo, Metadata Store"]
        Supervisor["Sidecar Supervisor (Restart + Circuit Breaker)"]
        Trait["FsProvider Trait"]
    end

    subgraph Backends["Platform & Native Plugins"]
        Win32["plugins/win32-shell-bridge (Sidecar .exe — JSON-RPC stdio / Named Pipe)"]
        Linux["plugins/linux-fs-fallback (POSIX Adapter)"]
    end

    Host --> Theme
    Host --> Views
    Host --> QModal
    Host --> JSPlugins
    JSPlugins -.-> Protocol
    Host <--> Cmds
    Cmds --> Engine
    Cmds --> Protocol
    Engine --> Trait
    Trait --> Supervisor
    Supervisor <-->|"JSON-RPC 2.0"| Win32
    Trait --> Linux
```

---

## 3. Core Rust `FsProvider` Trait

All filesystem reads, mutations, metadata inspection, and shell integrations flow through `FsProvider`, guaranteeing clean platform separation and deterministic testability with temp directories or mock providers.

```rust
use async_trait::async_trait;
use tokio_util::sync::CancellationToken;

#[async_trait]
pub trait FsProvider: Send + Sync {
    /// Returns the provider identifier (e.g., "win32-shell-bridge", "linux-fs-fallback").
    fn id(&self) -> &'static str;

    /// Returns capability flags supported on the current OS/provider.
    fn capabilities(&self) -> ProviderCapabilities;

    /// Cancellable directory listing with pagination/streaming-friendly output.
    /// Respects `options.include_hidden`, `options.include_system`, and `cancel`.
    async fn read_dir(
        &self,
        path: &str,
        options: ReadDirOptions,
        cancel: CancellationToken,
    ) -> Result<DirListing, FsError>;

    /// Stat a single entry including NTFS/POSIX attributes, symlink target, and ACL summary.
    async fn stat(&self, path: &str) -> Result<FileEntry, FsError>;

    /// Enumerate mounted volumes / drives with free and total bytes.
    async fn list_volumes(&self) -> Result<Vec<VolumeInfo>, FsError>;

    /// Enumerate virtual / well-known folders (This PC, Recycle Bin, Desktop, Downloads, Documents, WSL).
    async fn list_virtual_folders(&self) -> Result<Vec<VirtualFolder>, FsError>;

    /// Fetch or render a thumbnail bitmap/PNG for a file at `size_px` x `size_px`.
    async fn get_thumbnail(&self, path: &str, size_px: u32) -> Result<Option<ThumbnailPayload>, FsError>;

    /// Retrieve OS-native context menu items (e.g. IContextMenu on Windows).
    async fn get_native_context_menu(&self, paths: &[String]) -> Result<Vec<NativeMenuItem>, FsError>;

    /// Invoke a previously fetched OS-native context menu command.
    async fn invoke_native_context_menu(&self, paths: &[String], verb: &str) -> Result<(), FsError>;

    /// Core file mutations.
    async fn create_dir(&self, path: &str) -> Result<FileEntry, FsError>;
    async fn create_file(&self, path: &str) -> Result<FileEntry, FsError>;
    async fn rename(&self, from: &str, to: &str) -> Result<FileEntry, FsError>;
    async fn copy(&self, from: &str, to: &str, strategy: ConflictStrategy) -> Result<FileEntry, FsError>;
    async fn move_item(&self, from: &str, to: &str, strategy: ConflictStrategy) -> Result<FileEntry, FsError>;
    async fn trash(&self, paths: &[String]) -> Result<TrashResult, FsError>;
    async fn delete_permanent(&self, paths: &[String]) -> Result<(), FsError>;
    async fn restore_from_trash(&self, items: &[String]) -> Result<(), FsError>;
    async fn empty_trash(&self) -> Result<(), FsError>;

    /// Shell actions.
    async fn open_default(&self, path: &str) -> Result<(), FsError>;
    async fn show_properties(&self, path: &str) -> Result<(), FsError>;
    async fn get_acl_summary(&self, path: &str) -> Result<AclSummary, FsError>;
}
```

### 3.1 `FsError` Taxonomy
Every error crossing the IPC boundary is structured (never raw strings):
- `NotFound { path }`
- `AlreadyExists { path }`
- `AccessDenied { path, uac_recommended: bool, detail }`
- `Cancelled`
- `InvalidPath { path, reason }`
- `NotSupportedOnPlatform { feature, platform }`
- `IoError { code, message }`
- `SidecarUnavailable { reason, restarting: bool }`
- `Conflict { source, destination, source_meta, dest_meta }`

### 3.2 Stale-Race Cancellation
Each tab maintains a monotonically increasing `requestId: u64`. When a user navigates rapidly (`A → B → C`):
1. The host immediately emits `fs_cancel_request { tabId, requestId }` (and starts `C` with `requestId + 1`).
2. The Rust engine drops/cancels the `CancellationToken` stored for `tabId`'s previous request.
3. Both the backend (returns `FsError::Cancelled`) and frontend (ignores any response whose `requestId !== activeRequestId[tabId]`) enforce stale-write rejection.

### 3.3 Debounced Filesystem Watcher (50–100ms)
- Backed by `notify` (OS native: `ReadDirectoryChangesW` on Windows, `inotify` on Linux).
- Per-directory reference counting across tabs prevents duplicate OS watches.
- Raw events feed into a Tokio channel drained by a debounce task configured to **75 ms** (within the locked 50–100 ms budget, configurable in `[50, 100]`).
- Emits coalesced `fs://changed` events containing `{ path, kinds: ["created" | "modified" | "removed" | "renamed"], affectedPaths: string[] }`.

### 3.4 LRU Thumbnail Cache
- Thread-safe bounded LRU cache (`lru` crate / custom byte-budgeted LRU) in `apps/winfinder-core/src-tauri`.
- Cache key: `(canonical_path: String, modified_unix_ms: i64, size_bytes: u64, size_px: u32)`.
- Default budget: **64 MB** decoded/encoded PNG bytes in memory, evicting least-recently-used entries automatically.
- In-flight deduplication ensures rapid scrolls requesting the same path/size issue only one provider decode call.

---

## 4. JSON-RPC 2.0 Sidecar Protocol (`win32-shell-bridge`)

### 4.1 Transport Modes
1. **Default — stdio (`stdin`/`stdout`):** Newline-delimited UTF-8 JSON-RPC 2.0 (`\n`-terminated, strict single-line frames). `stderr` is reserved exclusively for structured diagnostics logs captured by the supervisor.
2. **Optional High-Throughput — Windows Named Pipe:** Enabled on Windows via `--pipe \\.\pipe\winfinder-<pid>-<random_hex_nonce>`. Protected with a per-user DACL so no other local user can connect. Framing uses 4-byte little-endian length prefix + UTF-8 JSON payload. Maximum frame size: **16 MiB**.

### 4.2 Handshake & Versioning
```json
// Host -> Sidecar
{"jsonrpc":"2.0","id":1,"method":"wf/initialize","params":{"protocolVersion":"1.0","hostVersion":"0.1.0","capabilities":{"namedPipe":false,"maxFrameBytes":16777216}}}

// Sidecar -> Host
{"jsonrpc":"2.0","id":1,"result":{"pluginId":"win32-shell-bridge","version":"0.1.0","platform":"windows","protocolVersion":"1.0","capabilities":{"shellThumbnails":true,"nativeContextMenu":true,"recycleBin":true,"ntfsAcl":true,"wslDiscovery":true,"propertiesDialog":true}}}
```

### 4.3 Core Method Namespace
| Method | Direction | Purpose |
|---|---|---|
| `wf/initialize` | Host → Sidecar | Protocol handshake & capability negotiation |
| `wf/ping` | Host → Sidecar | Liveness heartbeat |
| `wf/shutdown` | Host → Sidecar | Graceful termination |
| `wf/cancel` | Host → Sidecar | Cancel an in-flight request by `targetId` |
| `fs/readDir` | Host → Sidecar | Directory enumeration w/ hidden/system & NTFS flags |
| `fs/stat` | Host → Sidecar | Single-entry stat + symlink/junction target |
| `fs/volumes` | Host → Sidecar | Mounted drives + free/total space + label/filesystem |
| `fs/virtualFolders` | Host → Sidecar | `This PC`, `Recycle Bin`, `Desktop`, `Downloads`, `Documents`, `WSL` |
| `fs/getAclSummary` | Host → Sidecar | NTFS ACL summary (owner, inherited, summarized entries) |
| `shell/getThumbnail` | Host → Sidecar | `IShellItemImageFactory` PNG bytes (base64) |
| `shell/getContextMenu` | Host → Sidecar | `IContextMenu` items for selection |
| `shell/invokeContextMenu` | Host → Sidecar | Execute verb from `IContextMenu` |
| `shell/showProperties` | Host → Sidecar | Open native Windows Properties sheet |
| `shell/openDefault` | Host → Sidecar | `ShellExecuteExW` open / Open With |
| `shell/trash` | Host → Sidecar | Move items to Recycle Bin |
| `shell/restoreTrash` | Host → Sidecar | Restore Recycle Bin items |
| `shell/emptyTrash` | Host → Sidecar | Empty Recycle Bin |
| `shell/log` | Sidecar → Host (notif) | Structured diagnostic log event |

### 4.4 Platform Parity Rule for `win32-shell-bridge`
- `plugins/win32-shell-bridge/Cargo.toml` MUST place `windows`, `windows-sys`, etc. strictly under `[target.'cfg(windows)'.dependencies]`.
- On Linux/non-Windows targets, the binary compiles cleanly with zero warnings, responds to `wf/initialize`, `wf/ping`, `wf/shutdown`, and returns structured JSON-RPC error `-32010` (`NotSupportedOnPlatform`) for Win32-only methods.

---

## 5. `wf-plugin://` Custom Protocol

JS/TS UI plugins are served through a dedicated Tauri v2 custom URI scheme: `wf-plugin://<plugin-id>/<asset-path>`.

### 5.1 Strict Path Sanitization Algorithm
Every incoming `wf-plugin://` request MUST pass all checks in Rust before any filesystem read:
1. Validate `<plugin-id>` matches `^[a-z0-9][a-z0-9-_]{1,63}$` and exists in the loaded, validated plugin registry.
2. Decode percent-encoding **once**; reject invalid UTF-8, NUL bytes (`\0`), backslashes (`\`), drive-letter prefixes (`C:`), or leading slashes.
3. Reject any path segment equal to `.` or `..` (prevent traversal before hitting the OS).
4. Resolve `requested = plugin_root.join(relative_path)` and `canonical = fs::canonicalize(&requested)`.
5. Assert `canonical.starts_with(&canonical_plugin_root)` — **strict prefix check on canonicalized paths** (defeats symlink escapes).
6. Reject directories and enforce an explicit MIME allowlist (`.js`, `.mjs`, `.css`, `.json`, `.svg`, `.png`, `.jpg`, `.webp`, `.woff2`).
7. Set strict response headers:
   - `Content-Security-Policy: default-src 'none'; script-src wf-plugin:; style-src 'unsafe-inline' wf-plugin:; img-src wf-plugin: data:;`
   - `X-Content-Type-Options: nosniff`
   - `Access-Control-Allow-Origin: null` (or Tauri app origin only, never `*` for privileged assets).

---

## 6. Tauri v2 Capability Boundaries

- **ZERO** Tauri v1 `allowlist` configuration in `tauri.conf.json`.
- All permissions are declared in `apps/winfinder-core/src-tauri/capabilities/default.json` following least privilege:
  - `core:default`
  - `core:window:allow-close`, `core:window:allow-minimize`, `core:window:allow-toggle-maximize`, `core:window:allow-start-dragging`, `core:window:allow-set-focus`, `core:window:allow-is-maximized`, `core:window:allow-is-focused`
  - Custom application IPC commands registered via `tauri::generate_handler![...]` — never expose unrestricted shell execution (`shell:allow-execute` is NOT granted to the WebView; only the Rust supervisor spawns registered sidecars).
- **E2E IPC Test Bridge:** When running in Vite dev/test mode (`__WINFINDER_TEST_BRIDGE__` / `VITE_E2E_BRIDGE=1`), the frontend swaps the Tauri `invoke` transport with an in-memory deterministic FS/theme/plugin test harness so Playwright E2E runs cleanly on headless Ubuntu CI and Windows without requiring WebView2 automation.

---

## 7. Frameless Window Chrome Strategy

`tauri.conf.json` configures the main window with:
```json
{
  "decorations": false,
  "transparent": true,
  "shadow": true
}
```

| Platform | Backdrop Strategy | Borders, Snap & Maximize |
|---|---|---|
| **Windows 11** | `window-vibrancy::apply_mica` (or `apply_acrylic` per theme flag) + CSS Liquid Glass specular highlight/border layers | Native DWM shadow & rounded corners; `WM_NCHITTEST` custom resize border (6 px) + Aero Snap + taskbar-safe `SPI_GETWORKAREA` maximize bounds |
| **Windows 10** | Clean translucent CSS layer (no Win10 Acrylic drag-lag / stutter!) | Custom 6 px resize hit-test borders, `WM_NCHITTEST` Aero Snap (`HTCAPTION`, `HTMAXBUTTON`, `HTLEFT`…`HTBOTTOMRIGHT`), taskbar-safe maximize bounds respecting monitor work area |
| **Ubuntu Linux** | Pure CSS `backdrop-filter: blur(var(--wf-backdrop-blur))` + RGBA glass surface + CSS `border-radius: var(--wf-window-radius)` | Standard Tauri frameless resize handles & drag regions (`data-tauri-drag-region`) |

All `window-vibrancy` and Win32 subclassing (`WM_NCHITTEST`, `WM_GETMINMAXINFO`) live strictly under `#[cfg(windows)]`.

---

## 8. Persistence & Local Metadata Store

Stored in the OS app-data directory (`dirs` / Tauri `path().app_data_dir()`):
- `settings.json` — active theme ID, mode (`system` | `light` | `dark`), keymap preset (`windows` | `macos`), hidden/system file toggle, default view mode, icon size, sidebar width, disabled plugin IDs.
- `metadata.json` (or SQLite `metadata.db` with atomic writes / WAL) — file color tags keyed by canonical normalized path, pinned sidebar favorites, custom column widths, recent locations.
- Atomic write strategy: write to sibling `.tmp` file, `sync_all`, rename over target to prevent corruption on crash/power loss.

---

## 9. Frontend Architecture (`apps/winfinder-core`)

- **React 19 + TypeScript (`strict: true`) + Vite + Tailwind CSS + Framer Motion + Zustand + `@tanstack/react-virtual`.**
- **Stores (Zustand):**
  - `useTabsStore` — multi-tab state, history stack, path navigation, stale `requestId` tracking, drag reordering.
  - `useFsStore` — current directory entries, sort/filter state, hidden/system toggle, loading/error states, watcher sync.
  - `useSelectionStore` — active selection set, anchor index, marquee bounds, inline rename target.
  - `useTransferStore` — async copy/move/delete queue, circular progress metrics, conflict modal queue, Undo/Redo stack.
  - `useThemeStore` — loaded `theme.json`, resolved light/dark tokens, CSS variable injection onto `:root`, hot-swap.
  - `usePluginStore` — loaded JS plugins, isolated error states, merged context menu items, Quick Look previewers.
  - `useSettingsStore` — keymap preset, view preferences, About modal state.
- **Zero-Hardcoded-Theme Gate:** Automated ESLint/Vitest check verifies `apps/winfinder-core/src` does not contain hardcoded macOS traffic-light hex colors (`#FF5F57`, `#FEBC2E`, `#28C840`) or Finder-specific theme CSS.
