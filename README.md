<div align="center">

<img src="./docs/assets/winfinder-banner.jpeg" alt="WinFinder by Fintech Point Software Solutions" width="100%" />

<br />

# WinFinder

A fast, open-source file manager for Windows that brings the full power of Windows Explorer into a clean macOS Finder interface.

Built and maintained by [Fintech Point Software Solutions](https://ftpsofts.com).

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg?style=flat-square)](./LICENSE)
[![Tauri v2](https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri&logoColor=white)](https://tauri.app)
[![Rust](https://img.shields.io/badge/Rust-Backend-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![Platforms](https://img.shields.io/badge/OS-Windows%2010%20%7C%2011%20%7C%20Ubuntu-0078D6?style=flat-square&logo=windows&logoColor=white)](#platform-support)

[Features](#features) · [How It Works](#how-it-works) · [Getting Started](#getting-started) · [Themes & Plugins](#themes--plugins) · [Forgejo Mirror](https://git.ftpsofts.com/ftpsofts/win-finder)

</div>

---

## About

If you like how macOS Finder feels—smooth animations, Miller Columns, tabs, and instant Quick Look previews—but work on Windows every day, WinFinder is built for you.

Instead of hardcoding everything into one rigid app, WinFinder is split into a lightweight core, a theme engine, and a plugin system:

- **Swappable Themes:** The macOS Liquid Glass look is just a theme. Nothing about it is hardcoded into the core app, so anyone can build and switch to an Ubuntu, Windows 11, or custom theme without rebuilding the project.
- **Native & UI Plugins:** Windows-specific features (right-click shell menus, thumbnails, Recycle Bin, NTFS permissions) run inside a separate native plugin process. If a plugin ever crashes, WinFinder stays open.
- **Built for Large Folders:** Directory lists are virtualized to stay smooth even in folders with 50,000+ files, backed by cancellable background loading, a 75 ms debounced file watcher, and a 64 MiB thumbnail cache.

---

## Platform Support

| Platform | Window & Rendering | Filesystem Adapter | Status |
| :--- | :--- | :--- | :--- |
| **Windows 11** | Native Mica / Acrylic backdrop with Liquid Glass styling | `win32-shell-bridge` (JSON-RPC Sidecar) | Primary target |
| **Windows 10** | Translucent fallback without drag lag, Aero Snap, taskbar-safe maximize | `win32-shell-bridge` (JSON-RPC Sidecar) | Primary target |
| **Ubuntu Linux** | CSS `backdrop-filter` fallback | `linux-fs-fallback` (POSIX adapter) | Dev & CI testing |

---

## Features

| Area | What's Included |
| :--- | :--- |
| **Four Views** | **Icon**, **List** (sortable columns + expandable folders), **Column** (Miller Columns + Preview pane), and **Gallery** (large preview + filmstrip), all virtualized with `@tanstack/react-virtual`. |
| **Quick Look (`Space`)** | Press Space on any file to preview images, audio/video, code, JSON, Markdown, or file metadata—plus custom previewers added by plugins. |
| **File Operations** | Background copy/move/delete queue, file conflict dialog (Replace, Skip, Keep Both), Undo/Redo (`Ctrl+Z` / `Ctrl+Y`), Batch Rename, Get Info + NTFS permissions, Color Tags, and built-in ZIP support. |
| **Windows Integration** | Show/hide hidden and system files (`Ctrl+Shift+.` or `Ctrl+H`), real-time folder updates, virtual folders (This PC, Recycle Bin, WSL), and merged native + plugin right-click menus. |
| **Familiar Shortcuts** | Uses **Windows shortcuts by default** (`Enter` opens, `F2` renames), with a one-click switch to **macOS shortcuts** (`Enter` renames, `Ctrl/⌘+O` opens). |

---

## How It Works

WinFinder keeps the UI, the core app, and the OS-level code completely separate:

1. **`apps/winfinder-core`** handles windows, tabs, state, and loading themes/plugins. It reads all colors, borders, and layout rules from the active `theme.json`.
2. **`plugins/win32-shell-bridge`** runs as a standalone Rust sidecar talking to the core over JSON-RPC 2.0 (stdio / Named Pipe). On Linux, **`plugins/linux-fs-fallback`** takes its place so you can develop and test everything natively on Ubuntu.

```mermaid
flowchart LR
    Core["apps/winfinder-core<br/>(Tauri v2 + React 19)"]
    SDK["packages/<br/>theme-sdk · plugin-sdk · shared-types"]
    Theme["themes/<br/>macos-liquid-finder · minimal-test-theme"]
    JS["plugins/sample-hello-plugin<br/>(wf-plugin://)"]
    Win32["plugins/win32-shell-bridge<br/>(Windows JSON-RPC Sidecar)"]
    Linux["plugins/linux-fs-fallback<br/>(Ubuntu POSIX Adapter)"]

    Core --> SDK
    Core --> Theme
    Core --> JS
    Core --> Win32
    Core --> Linux
```

<details>
<summary><strong>Project Structure</strong></summary>

```text
winfinder/
├── apps/winfinder-core/             # Tauri v2 shell, Rust engine, and React 19 host
├── packages/
│   ├── theme-sdk/                   # theme.json schema, validator, and CSS token loader
│   ├── plugin-sdk/                  # manifest.json schema, CSP, and capability guards
│   └── shared-types/                # Shared TypeScript & Rust types + FsProvider trait
├── themes/
│   ├── macos-liquid-finder/         # Default macOS Liquid Glass theme
│   └── minimal-test-theme/          # High-contrast theme with right-side window controls
├── plugins/
│   ├── win32-shell-bridge/          # Core Windows native sidecar (JSON-RPC 2.0)
│   ├── linux-fs-fallback/           # Linux POSIX adapter for local dev & CI
│   └── sample-hello-plugin/         # Example JS plugin (context menu + Quick Look)
└── docs/                            # PRD.md, ARCHITECTURE.md, THEME_SDK.md, PLUGIN_SDK.md
```

</details>

---

## Getting Started

Clone the repository from GitHub or our Forgejo mirror:

```bash
# GitHub
git clone [https://github.com/ftpsofts/win-finder.git](https://github.com/ftpsofts/win-finder.git)

# Forgejo Mirror
git clone [https://git.ftpsofts.com/ftpsofts/win-finder.git](https://git.ftpsofts.com/ftpsofts/win-finder.git)

cd win-finder
npm install
```

### Running Checks & Tests

```bash
# Rust workspace check and unit tests
cargo check --workspace
cargo test --workspace

# Theme decoupling lint and TypeScript typecheck
npm run lint:no-hardcoded-theme
npm run typecheck

# Frontend unit tests and production build
npm run test
npm run build

# End-to-end tests (Playwright)
npx playwright install chromium && npm run test:e2e
```

---

## Themes & Plugins

Want to create a new theme (like Ubuntu/Yaru or Windows 11) or write a plugin for Git status badges, cloud drives, or custom file previews? Start with the docs:

| Guide | Documentation | Schema |
| :--- | :--- | :--- |
| **Building a Theme** | [`docs/THEME_SDK.md`](./docs/THEME_SDK.md) | `packages/theme-sdk/schema/theme.v1.json` |
| **Building a Plugin** | [`docs/PLUGIN_SDK.md`](./docs/PLUGIN_SDK.md) | `packages/plugin-sdk/schema/plugin.v1.json` |
| **Architecture & PRD** | [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | [`docs/PRD.md`](./docs/PRD.md) |

---

## License & Credits

WinFinder is open-source software licensed under the [Apache-2.0 License](./LICENSE), developed by **[Fintech Point Software Solutions](https://ftpsofts.com)**.

- **Website:** [ftpsofts.com](https://ftpsofts.com)
- **GitHub:** [github.com/ftpsofts/win-finder](https://github.com/ftpsofts/win-finder)
- **Forgejo Mirror:** [git.ftpsofts.com/ftpsofts/win-finder](https://git.ftpsofts.com/ftpsofts/win-finder)
- **Sponsor:** [github.com/sponsors/ftpsofts](https://github.com/sponsors/ftpsofts)