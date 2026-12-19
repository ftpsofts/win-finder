<div align="center">

<img src="./docs/assets/winfinder-banner.gif" alt="WinFinder by Fintech Point Software Solutions" width="100%" />

<br />

# WinFinder

A fast, open-source file manager for Windows that feels like macOS Finder but works the way Windows users expect.

Built by [Fintech Point Software Solutions](https://ftpsofts.com).

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg?style=flat-square)](./LICENSE)
[![Tauri v2](https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri&logoColor=white)](https://tauri.app)
[![Rust](https://img.shields.io/badge/Rust-Backend-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![Platforms](https://img.shields.io/badge/OS-Windows%2010%20%7C%2011%20%7C%20Ubuntu-0078D6?style=flat-square&logo=windows&logoColor=white)](#platform-support)

[Features](#features) · [How It Works](#how-it-works) · [Getting Started](#getting-started) · [Themes & Plugins](#themes--plugins) · [Forgejo Mirror](https://git.ftpsofts.com/ftpsofts/win-finder)

</div>

---

## About

WinFinder is for people who like Finder's clean layout, tabs, Miller Columns, and Quick Look previews, while using Windows every day.

The app is split into three parts:

- **Swappable themes:** The default liquid glass look lives in its own theme package, not inside the core app. You can swap themes or build your own without touching the app code.
- **Plugins:** Built-in and external plugins add extra features like real file icons, custom previews, and Windows shell integration. You can turn plugins on or off in Settings.
- **Fast on big folders:** File lists only render what's visible on screen, so folders with 50,000+ items stay smooth. Background loading cancels cleanly when you click into another folder, and thumbnails are cached in memory.

---

## Features

| Area | What you get |
| :--- | :--- |
| **Four views** | **Icon**, **List** (sortable columns and expandable folders), **Column** (Miller Columns with a preview pane), and **Gallery** (big preview with a filmstrip). Hold **`Ctrl`/`Cmd` + mouse wheel** in Icon view to smoothly resize icons. |
| **Liquid water glass look** | Translucent light and dark theme with subtle drifting water-light shading across the whole window, frosted panels, and Windows 11 Acrylic blur. Animations turn off if your system prefers reduced motion. |
| **Real file and folder icons** | Includes the **`file-icons`** plugin with **1,261 SVG icons** (from Material Icon Theme, MIT). It matches file extensions, compound extensions (like `.test.tsx` or `.tar.gz`), exact filenames (like `package.json`, `Cargo.toml`, `Dockerfile`), and even guesses folder icons from names like *Wedding Photos*, *Client Invoices*, or *Game Saves*. Works completely offline and can be toggled in Settings. |
| **Built-in ZIP & Unzip** | No extra archive app needed. **Compress** with Deflate, Zstd, BZip2, or Store, compression levels 0–9, **AES-256 password protection**, exclude patterns (like `node_modules, .git`), root-folder toggle, and archive comments. **Open/Extract** lets you browse contents, search entries, extract only selected files, unlock encrypted ZIPs, pick where to extract (*Here*, *Folder*, or *Custom*), handle duplicates (*Replace*, *Skip*, *Keep Both*), flatten or keep folders, and run an integrity test. |
| **PDF password tools** | Open locked PDFs right inside **Quick Look** by entering the password. You can also **set, change, or remove AES-256 passwords** on PDFs, choose Print / Copy / Modify / Annotate permissions, and save as a copy so your original file stays safe. |
| **Quick Look (`Space`)** | Preview images, video, audio, PDFs, code, JSON, Markdown, and text files without opening another app. |
| **3rd-party app support** | Right-click menus show **Windows-registered app actions** for the selected file or folder (like editors and terminals) alongside *Show in File Explorer* and *Windows Properties*. Other apps can also launch WinFinder to open a folder or select a file using a plain path, `/select,<path>`, `--select <path>`, or `file://` URL — if WinFinder is already open, it brings that window forward instead of opening a duplicate. |
| **Everyday file tools** | Tabs, drag and drop (including dragging files out to browsers and other apps), copy/move queue, conflict prompt (*Replace*, *Skip*, *Keep Both*), Undo/Redo (`Ctrl+Z` / `Ctrl+Y`), Batch Rename, Get Info with NTFS info, color tags, and show/hide hidden & system files (`Ctrl+Shift+.` or `Ctrl+H`). |
| **Shortcuts** | Uses **Windows shortcuts by default** (`Enter` opens, `F2` renames, **`F5` / `Ctrl+R`** refreshes the current folder without reloading the app). Switch to **macOS shortcuts** (`Enter` renames, `Ctrl/⌘+O` opens) in one click from the status bar or Settings. |

---

## Platform Support

| Platform | Window look | Filesystem adapter | Status |
| :--- | :--- | :--- | :--- |
| **Windows 11** | Native Acrylic backdrop with liquid water glass | Windows Registry menu + `win32-shell-bridge` | Primary target |
| **Windows 10** | Translucent fallback without drag lag, Aero Snap | Windows Registry menu + `win32-shell-bridge` | Primary target |
| **Ubuntu Linux** | CSS `backdrop-filter` fallback | `linux-fs-fallback` (POSIX) | Dev & CI |

---

## How It Works

1. **`apps/winfinder-core`** runs the Tauri v2 window, Rust file engine (directory watching that releases handles when you leave or rename folders, ZIP/Unzip, PDF security, launch arg handling, and Windows shell menu discovery), and the React 19 UI.
2. **`themes/macos-liquid-finder`** controls colors, glass blur, layout, and window buttons.
3. **`plugins/file-icons`** provides the offline SVG icon pack and folder-name matcher.
4. **`plugins/win32-shell-bridge`** is the Windows sidecar; **`plugins/linux-fs-fallback`** handles POSIX systems for development and CI.

```mermaid
flowchart LR
    Core["apps/winfinder-core<br/>(Tauri v2 + React 19)"]
    SDK["packages/<br/>theme-sdk · plugin-sdk · shared-types"]
    Theme["themes/<br/>macos-liquid-finder"]
    Icons["plugins/file-icons<br/>(1,261 SVG Icons)"]
    Win32["plugins/win32-shell-bridge<br/>(Windows Sidecar)"]
    Linux["plugins/linux-fs-fallback<br/>(POSIX Adapter)"]

    Core --> SDK
    Core --> Theme
    Core --> Icons
    Core --> Win32
    Core --> Linux
```

<details>
<summary><strong>Project Structure</strong></summary>

```text
win-finder/
├── apps/winfinder-core/             # Tauri v2 shell, Rust engine, and React 19 UI
├── packages/
│   ├── theme-sdk/                   # theme.json schema, validator, and token loader
│   ├── plugin-sdk/                  # manifest.json schema, CSP, and capability guards
│   └── shared-types/                # Shared TypeScript & Rust types + FsProvider trait
├── themes/
│   └── macos-liquid-finder/         # Default liquid water glass theme
├── plugins/
│   ├── file-icons/                  # 1,261 real SVG file & folder icons (MIT)
│   ├── win32-shell-bridge/          # Windows native sidecar (JSON-RPC 2.0)
│   └── linux-fs-fallback/           # Linux POSIX adapter for local dev & CI
└── docs/                            # PRD.md, ARCHITECTURE.md, THEME_SDK.md, PLUGIN_SDK.md
```

</details>

---

## Getting Started

```bash
# GitHub
git clone https://github.com/ftpsofts/win-finder.git

# Forgejo Mirror
git clone https://git.ftpsofts.com/ftpsofts/win-finder.git

cd win-finder
npm install
```

### Checks, Tests & Installers

```bash
# Rust checks and unit tests
cargo check --workspace
cargo test -p winfinder-core --lib

# Theme check and TypeScript check
npm run lint:no-hardcoded-theme
npm run typecheck

# Frontend unit tests and production build
npm test
npm run build

# Build Windows MSI and NSIS installers
npx --workspace apps/winfinder-core tauri build --bundles msi --bundles nsis

# End-to-end tests (Playwright)
npx playwright install chromium && npm run test:e2e
```

---

## Themes & Plugins

Want to make your own theme or plugin? Check the guides:

| Guide | Documentation | Schema |
| :--- | :--- | :--- |
| **Themes** | [`docs/THEME_SDK.md`](./docs/THEME_SDK.md) | `packages/theme-sdk/schema/theme.v1.json` |
| **Plugins** | [`docs/PLUGIN_SDK.md`](./docs/PLUGIN_SDK.md) | `packages/plugin-sdk/schema/plugin.v1.json` |
| **Architecture & PRD** | [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | [`docs/PRD.md`](./docs/PRD.md) |

---

## License & Credits

WinFinder is licensed under the [Apache-2.0 License](./LICENSE), built by **[Fintech Point Software Solutions](https://ftpsofts.com)**.

The `file-icons` plugin includes icons from [Material Icon Theme](https://github.com/material-extensions/material-icon-theme) by Philipp Kief, licensed under MIT (see [`plugins/file-icons/LICENSE`](./plugins/file-icons/LICENSE)).

- **Website:** [ftpsofts.com](https://ftpsofts.com)
- **GitHub:** [github.com/ftpsofts/win-finder](https://github.com/ftpsofts/win-finder)
- **Forgejo Mirror:** [git.ftpsofts.com/ftpsofts/win-finder](https://git.ftpsofts.com/ftpsofts/win-finder)
- **Sponsor:** [github.com/sponsors/ftpsofts](https://github.com/sponsors/ftpsofts)
