<div align="center">

<img src="./docs/assets/winfinder-banner.gif" alt="WinFinder by Fintech Point Software Solutions" width="100%" />

# WinFinder

A Windows file manager with Finder-style views, built-in archive and PDF tools, and dedicated FTP/FTPS and SSH/SFTP plugins.

Built by [Fintech Point Software Solutions](https://ftpsofts.com).

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-555555?style=flat-square)](./LICENSE)
[![Tauri v2](https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri&logoColor=white)](https://tauri.app)
[![Rust](https://img.shields.io/badge/Rust-Engine-1F2328?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org)
[![React 19](https://img.shields.io/badge/React-19-2F363D?style=flat-square&logo=react&logoColor=61DAFB)](https://react.dev)
[![Platforms](https://img.shields.io/badge/OS-Windows%2010%20%7C%2011%20%7C%20Ubuntu-3B434B?style=flat-square)](#platform-support)

[Features](#features) · [How It Works](#how-it-works) · [Getting Started](#getting-started) · [Contributing](#contributing-and-releases) · [Git FTP Softs](https://git.ftpsofts.com/ftpsofts/win-finder)

</div>

---

WinFinder is built for people who want Miller Columns, tabs, and <kbd>Space</kbd> previews on Windows without giving up Windows shortcuts, native executable icons, or Explorer-level shell menus. Everything beyond the core engine lives in swappable theme and plugin packages.

## Features

Select any guide to see how a feature works, layout previews, and step-by-step instructions.

| Feature | Summary | Guide |
| :--- | :--- | :--- |
| **Views, Search, and Trash** | Icon, List, Column, and Gallery views (virtualized for 50,000+ items), tabs, recursive subdirectory search, drag and drop, undo/redo, batch rename, and a dedicated Trash bar with **Empty Trash**, **Restore**, and **Delete Permanently**. | [Read guide](./docs/features/views-and-navigation.md) |
| **FTP / FTPS Client** | Pure-Rust dual-pane workspace (`suppaftp` + `rustls`): Site Manager, Plain / Explicit / Implicit FTPS, cert pinning, `MLSD` + Unix/DOS `LIST` parser, atomic uploads, resume, `SITE CHMOD`, directory compare, raw command console, and masked logs. | [Read guide](./docs/features/ftp-ftps.md) |
| **SSH / SFTP Client** | Pure-Rust workspace (`russh` + `russh-sftp`): `~/.ssh/config` import, `known_hosts` SHA-256 verification with mismatch blocking, Ed25519 key generator, dual-pane SFTP with SHA-256 upload check, command terminal, and local `-L` port forwarding. | [Read guide](./docs/features/ssh-sftp.md) |
| **File & Executable Icons** | Real embedded Windows shell icons for `.exe`, `.msi`, `.lnk`, `.scr`, `.cpl`, and `.ico` files, paired with 1,261 offline Material Icon Theme SVGs (compound extensions, exact filenames, and folder-name guessing). | [Read guide](./docs/features/file-icons.md) |
| **Liquid Glass Theme** | Standalone light/dark theme package using `--wf-*` design tokens, Windows 11 Acrylic, Windows 10 blur fallback, CSS `backdrop-filter` on Linux, and reduced-motion support. | [Read guide](./docs/features/liquid-glass-theme.md) |
| **ZIP & Unzip** | Deflate, Zstd, BZip2, and Store compression (levels 0–9), AES-256 password protection, exclude patterns, selective extraction, duplicate handling, and integrity checks. | [Read guide](./docs/features/archives-zip.md) |
| **PDF Password Tools** | Unlock encrypted PDFs inline inside Quick Look, set or change AES-256 open/owner passwords, configure Print/Copy/Modify/Annotate permissions, and save unlocked copies safely. | [Read guide](./docs/features/pdf-security.md) |
| **Quick Look & Shortcuts** | <kbd>Space</kbd> previews for media, PDFs, code, and text; one-click switch between Windows and macOS keymaps; floating context menus with Windows-registered app verbs and single-instance launch arguments. | [Read guide](./docs/features/quick-look-and-shortcuts.md) |

---

## Platform Support

| Platform | Window backdrop | Filesystem adapter | Status |
| :--- | :--- | :--- | :--- |
| Windows 11 | Native Acrylic via DWM | Windows Registry menus + `win32-shell-bridge` | Primary target |
| Windows 10 | Lightweight blur fallback (no drag lag) | Windows Registry menus + `win32-shell-bridge` | Primary target |
| Ubuntu Linux | CSS `backdrop-filter` | `linux-fs-fallback` (POSIX) | Dev and CI |

---

## How It Works

WinFinder separates the host shell, themes, and plugins so features can be toggled, audited, or replaced independently.

```mermaid
flowchart LR
    Core["apps/winfinder-core<br/>Tauri v2 · Rust · React 19"]
    SDK["packages/<br/>theme-sdk · plugin-sdk · shared-types"]
    Theme["themes/macos-liquid-finder<br/>Design tokens & glass"]
    Icons["plugins/file-icons<br/>1,261 offline SVGs"]
    Ftp["plugins/ftp-client<br/>suppaftp · rustls"]
    Ssh["plugins/ssh-client<br/>russh · russh-sftp"]
    Os["win32-shell-bridge /<br/>linux-fs-fallback"]

    Core --> SDK
    Core --> Theme
    Core --> Icons
    Core --> Ftp
    Core --> Ssh
    Core --> Os
```

<details>
<summary>Project structure</summary>

```text
win-finder/
├── apps/winfinder-core/             # Tauri v2 shell, Rust engine, and React 19 UI
├── packages/
│   ├── theme-sdk/                   # theme.json schema, validator, and token loader
│   ├── plugin-sdk/                  # manifest.json schema, CSP, and capability guards
│   └── shared-types/                # Shared TypeScript & Rust types + FsProvider trait
├── themes/
│   └── macos-liquid-finder/         # Default light/dark liquid glass theme
├── plugins/
│   ├── file-icons/                  # 1,261 SVG file & folder icons (MIT)
│   ├── ftp-client/                  # Dedicated FTP / FTPS client plugin
│   ├── ssh-client/                  # Dedicated SSH / SFTP client plugin
│   ├── win32-shell-bridge/          # Windows native sidecar (JSON-RPC 2.0)
│   └── linux-fs-fallback/           # POSIX adapter for Linux dev & CI
├── scripts/
│   ├── bump-version.mjs             # Single-source SemVer bumper (patch/minor/major)
│   └── check-no-hardcoded-theme.mjs # Prevents theme colors leaking into core
└── docs/
    ├── features/                    # Per-feature visual guides and instructions
    ├── ARCHITECTURE.md
    ├── PLUGIN_SDK.md
    ├── THEME_SDK.md
    └── PRD.md
```

</details>

---

## Getting Started

```bash
git clone https://github.com/ftpsofts/win-finder.git
cd win-finder
npm install
```

### Development Checks and Builds

```bash
# Rust checks and unit tests
cargo check --workspace
cargo test -p winfinder-core --lib
cargo test -p winfinder-ftp-client -p winfinder-ssh-client

# Theme guard, TypeScript check, and frontend unit tests
npm run lint:no-hardcoded-theme
npm run typecheck
npm test

# Production web build
npm run build

# Windows installers (MSI and NSIS)
npx --workspace apps/winfinder-core tauri build --bundles msi --bundles nsis

# End-to-end tests (Playwright)
npx playwright install chromium && npm run test:e2e
```

---

## Contributing and Releases

Development follows a branch → Pull Request → CI → Squash merge flow, with `main` protected from direct pushes. Releases are built automatically on GitHub Actions (`windows-latest`) with `.msi`, NSIS `-setup.exe`, and `SHA256SUMS.txt` artifacts when a `vX.Y.Z` tag is pushed or the release workflow is dispatched manually.

See [CONTRIBUTING.md](./CONTRIBUTING.md) for branch naming, Conventional Commits, version bumping (`npm run version:bump`), and maintainer ruleset setup.

### SDK & Architecture Docs

| Topic | Document | Schema |
| :--- | :--- | :--- |
| Themes | [docs/THEME_SDK.md](./docs/THEME_SDK.md) | `packages/theme-sdk/schema/theme.v1.json` |
| Plugins | [docs/PLUGIN_SDK.md](./docs/PLUGIN_SDK.md) | `packages/plugin-sdk/schema/plugin.v1.json` |
| Architecture | [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | [docs/PRD.md](./docs/PRD.md) |

---

## License and Credits

WinFinder is licensed under the [Apache-2.0 License](./LICENSE) and built by [Fintech Point Software Solutions](https://ftpsofts.com).

The `file-icons` plugin bundles icons from [Material Icon Theme](https://github.com/material-extensions/material-icon-theme) by Philipp Kief (MIT, see [plugins/file-icons/LICENSE](./plugins/file-icons/LICENSE)).

- Website: [ftpsofts.com](https://ftpsofts.com)
- GitHub: [github.com/ftpsofts/win-finder](https://github.com/ftpsofts/win-finder)
- Mirror (Forgejo): [git.ftpsofts.com/ftpsofts/win-finder](https://git.ftpsofts.com/ftpsofts/win-finder)
- Sponsor: [github.com/sponsors/ftpsofts](https://github.com/sponsors/ftpsofts)
