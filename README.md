<div align="center">

<img src="./docs/assets/winfinder-banner.jpeg" alt="WinFinder by Fintech Point Software Solutions" width="100%" />

<br />

# WinFinder

**Complete Windows filesystem & shell power, wrapped in a 60–120fps macOS Tahoe (Liquid Glass) Finder experience.**

*Built & open-sourced by [Fintech Point Software Solutions](https://ftpsofts.com)*

[![License](https://img.shields.io/badge/License-Apache--2.0-blue.svg?style=flat-square)](./LICENSE)
[![Tauri v2](https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri&logoColor=white)](https://tauri.app)
[![Rust](https://img.shields.io/badge/Rust-Engine-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![Platforms](https://img.shields.io/badge/OS-Windows%2010%20%7C%2011%20%7C%20Ubuntu-0078D6?style=flat-square&logo=windows&logoColor=white)](#platform-support)

[Features](#-key-features) • [Architecture](#-how-it-works) • [Quick Start](#-development--quality-gates) • [Build a Theme / Plugin](#-extensibility--sdks) • [Forgejo Mirror](https://git.ftpsofts.com/ftpsofts/win-finder)

</div>

---

## ✨ Why WinFinder?

Windows Explorer is powerful under the hood, while macOS Finder is beloved for its fluid animations, Miller Columns, and Quick Look. **WinFinder** bridges both worlds—without locking you into one look or bloating the core.

- **🎨 100% Theme-Driven UI:** Zero hardcoded macOS styling in the core. Swap between **macOS Liquid Glass**, high-contrast themes, or future community themes (like Ubuntu/Yaru or Windows 11) live—no rebuild required.
- **🔌 Crash-Proof Plugin System:** Deep Windows Shell features (`IContextMenu`, thumbnails, Recycle Bin, NTFS ACLs) run in a decoupled native sidecar plugin, while UI plugins load safely via `wf-plugin://`.
- **⚡ Built for Speed:** Virtualized for **50,000+ files**, with cancellable async directory reads, a 75 ms debounced watcher, and a 64 MiB LRU thumbnail cache.

---

## 🖥️ Platform Support

| Platform | Window & Visual Engine | Filesystem Adapter | Status |
| :--- | :--- | :--- | :--- |
| **Windows 11** | Native Mica / Acrylic vibrancy + Liquid Glass specular borders | `win32-shell-bridge` (JSON-RPC Sidecar) | ✅ Primary Target |
| **Windows 10** | Drag-safe translucent fallback + Aero Snap + taskbar-safe maximize | `win32-shell-bridge` (JSON-RPC Sidecar) | ✅ Primary Target |
| **Ubuntu Linux** | CSS `backdrop-filter` glass fallback | `linux-fs-fallback` (Full POSIX parity) | ✅ Dev & CI Parity |

---

## 🚀 Key Features

| Category | Capabilities |
| :--- | :--- |
| **4 Virtualized Views** | **Icon**, **List** (sortable + inline subfolder disclosure), **Column** (Miller Columns + Preview Inspector), and **Gallery** (stage + horizontal filmstrip) powered by `@tanstack/react-virtual`. |
| **Quick Look (`Space`)** | Floating Liquid Glass modal supporting images, video/audio, code/JSON/Markdown, metadata fallback, and isolated third-party plugin previewers. |
| **Power File Engine** | Async Transfer Queue, Conflict Resolution modal, Undo/Redo stack (`Ctrl+Z`/`Ctrl+Y`), Batch Rename, Get Info + NTFS ACL summary, Color Tags, and ZIP inspect/extract/compress. |
| **Native Shell & Hidden Files** | Toggle hidden & system files (`Ctrl+Shift+.` / `Ctrl+H`), real-time watcher, virtual folders, and merged native + plugin context menus. |
| **Flexible Keymaps** | **Windows-native default** (`Enter` opens / `F2` renames) with a **1-click macOS Finder toggle** (`Enter` renames / `Ctrl/⌘+O` opens). |

---

## 🧩 How It Works

WinFinder enforces two strict decoupling invariants:
1. **Zero hardcoded theme in core:** `apps/winfinder-core` renders entirely from the active `theme.json` + `--wf-*` CSS token contract.
2. **Decoupled OS Shell plugin:** `plugins/win32-shell-bridge` runs as a native Rust sidecar over JSON-RPC 2.0 (stdio / Named Pipe), while `plugins/linux-fs-fallback` provides full POSIX parity on Ubuntu.

```mermaid
flowchart LR
    Core["apps/winfinder-core<br/>(Tauri v2 + React 19)"]
    SDK["packages/<br/>theme-sdk · plugin-sdk · shared-types"]
    Theme["themes/<br/>macos-liquid-finder · minimal-test-theme"]
    JS["plugins/sample-hello-plugin<br/>(wf-plugin://)"]
    Win32["plugins/win32-shell-bridge<br/>(Windows JSON-RPC Sidecar)"]
    Linux["plugins/linux-fs-fallback<br/>(Ubuntu POSIX FsProvider)"]

    Core --> SDK
    Core --> Theme
    Core --> JS
    Core --> Win32
    Core --> Linux
```

<details>
<summary><strong>📁 Explore Monorepo Layout</strong></summary>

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

</details>

---

## 🛠️ Development & Quality Gates

Clone from either **GitHub** or our self-hosted **Forgejo** mirror:

```bash
# GitHub
git clone [https://github.com/ftpsofts/win-finder.git](https://github.com/ftpsofts/win-finder.git)

# Or Forgejo Mirror
git clone [https://git.ftpsofts.com/ftpsofts/win-finder.git](https://git.ftpsofts.com/ftpsofts/win-finder.git)

cd win-finder
npm install
```

Run all 5 Quality Gates locally:

```bash
# 1. Rust Workspace Check & Tests
cargo check --workspace
cargo test --workspace

# 2. Theme Decoupling & Strict TypeScript
npm run lint:no-hardcoded-theme
npm run typecheck

# 3. Unit Tests & Production Build
npm run test
npm run build

# 4. End-to-End Tests (Playwright)
npx playwright install chromium && npm run test:e2e
```

---

## 🧰 Extensibility & SDKs

Want to build an **Ubuntu/Yaru theme**, a **Git status badge plugin**, or a **custom Quick Look previewer**?

| Build