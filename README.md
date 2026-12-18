# WinFinder

**Open-source Windows File Manager replacement by [Fintech Point Software Solutions](https://ftpsofts.com)** — delivering complete Windows filesystem & shell power inside a **60–120fps macOS Tahoe (Liquid Glass) Finder UI/UX**.

- **License:** Apache-2.0
- **Dual-hosted:** GitHub & Forgejo (`git.ftpsofts.com`)
- **Platforms:** Windows 11 (Mica/Acrylic), Windows 10 (drag-safe translucent + Aero Snap), Ubuntu Linux (POSIX parity + CI)

---

## Architecture

WinFinder enforces two strict decoupling invariants:
1. **Zero hardcoded theme in core:** `apps/winfinder-core` renders entirely from the active `theme.json` + `--wf-*` CSS token contract.
2. **Decoupled OS Shell plugin:** `plugins/win32-shell-bridge` runs as a native Rust sidecar over JSON-RPC 2.0 (stdio / Named Pipe). On Ubuntu Linux, `plugins/linux-fs-fallback` provides full POSIX parity.

```mermaid
flowchart LR
    Core["apps/winfinder-core (Tauri v2 + React 19)"]
    Theme["themes/macos-liquid-finder | minimal-test-theme"]
    SDK["packages/theme-sdk · plugin-sdk · shared-types"]
    Win32["plugins/win32-shell-bridge (JSON-RPC Sidecar)"]
    Linux["plugins/linux-fs-fallback (POSIX FsProvider)"]
    JS["plugins/sample-hello-plugin (wf-plugin://)"]

    Core --> SDK
    Core --> Theme
    Core --> JS
    Core --> Win32
    Core --> Linux
```

## Monorepo Layout

```text
winfinder/
├── apps/winfinder-core/             # Tauri v2 shell + Rust engine + React 19 host
├── packages/
│   ├── theme-sdk/                   # theme.json schema, validator & CSS token loader
│   ├── plugin-sdk/                  # manifest.json schema, CSP & capability guards
│   └── shared-types/                # Shared TS & Rust DTOs + FsProvider trait
├── themes/
│   ├── macos-liquid-finder/         # Default Tahoe Liquid Glass theme (left traffic lights)
│   └── minimal-test-theme/          # Secondary theme (right controls, high contrast)
├── plugins/
│   ├── win32-shell-bridge/          # Core Windows native sidecar (JSON-RPC 2.0)
│   ├── linux-fs-fallback/           # Full POSIX FsProvider adapter
│   └── sample-hello-plugin/         # Reference JS UI plugin (context menu + Quick Look)
└── docs/                            # PRD.md, ARCHITECTURE.md, THEME_SDK.md, PLUGIN_SDK.md, PROGRESS.md
```

## Key Features
- **4 Virtualized Views (`@tanstack/react-virtual`):** Icon, List (sortable + inline subfolder disclosure), Column (Miller Columns + Preview Inspector), Gallery (stage + horizontal filmstrip) — tested with 50,000+ items.
- **File Engine:** Cancellable async directory enumeration (stale-race guard), 75 ms debounced watcher, 64 MiB LRU thumbnail cache, async Transfer Queue, Conflict Resolution modal, Undo/Redo stack, Batch Rename, Get Info + ACL summary, Color Tags, ZIP inspect/extract/compress.
- **Quick Look (`Space`) & Context Menus:** Floating glass modal supporting images, text/code/JSON/Markdown, metadata fallback, and isolated plugin previewers.
- **Keymap Presets:** Windows-native default (`Enter` opens / `F2` renames) with 1-click macOS Finder toggle (`Enter` renames / `Ctrl/⌘+O` opens).

## Development & Quality Gates

```bash
# Install dependencies
npm install

# Verify all 5 Quality Gates
cargo check --workspace
cargo test --workspace
npm run lint:no-hardcoded-theme
npm run typecheck
npm run test
npm run build
npx playwright install chromium && npm run test:e2e
```

## SDK Quickstart
- **Create a Theme:** Read [`docs/THEME_SDK.md`](./docs/THEME_SDK.md) and validate against `packages/theme-sdk/schema/theme.v1.json`.
- **Create a Plugin:** Read [`docs/PLUGIN_SDK.md`](./docs/PLUGIN_SDK.md) and validate against `packages/plugin-sdk/schema/plugin.v1.json`.

## Credits & Sponsor
Built and maintained by **Fintech Point Software Solutions** under the [Apache-2.0 License](./LICENSE).
- Website: [ftpsofts.com](https://ftpsofts.com)
- Forgejo Mirror: [git.ftpsofts.com/fintechpoint/winfinder](https://git.ftpsofts.com/fintechpoint/winfinder)
- Sponsor: [github.com/sponsors/fintechpoint](https://github.com/sponsors/fintechpoint)
