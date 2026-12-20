# File Icons and Native App Icons

[Back to README](../../README.md)

WinFinder ships with an offline icon pack for files and folders, and pulls real embedded icons directly from Windows executables and shortcuts so games, installers, and desktop apps look familiar.

```mermaid
flowchart TD
    Entry["File or folder entry"]
    Shell{"Windows executable?<br/>.exe .msi .lnk .scr .cpl .ico"}
    Extract["IShellItemImageFactory::GetImage<br/>cached at 64 px or 128 px"]
    Pack{"file-icons plugin enabled?"}
    Svg["1,261 Material Icon Theme SVGs<br/>compound ext · exact name · folder guess"]
    Fallback["Monochrome line icon fallback"]

    Entry --> Shell
    Shell -- Yes --> Extract
    Extract -- Found --> Done["Render icon"]
    Extract -- Missing --> Pack
    Shell -- No --> Pack
    Pack -- Match --> Svg
    Svg --> Done
    Pack -- Disabled or no match --> Fallback
    Fallback --> Done
```

## Real Windows Executable Icons

On Windows, WinFinder extracts the actual shell icon for:

- `.exe` applications and games
- `.msi` installers
- `.lnk` shortcuts (including target icons)
- `.scr` screensavers, `.cpl` control panel items, and `.ico` files

Icons are requested at 64 px (small views) or 128 px (large Icon view) with alpha un-premultiplication so edges stay clean on both light and dark backgrounds, then cached in memory via the same LRU cache used for image thumbnails.

## Offline SVG Icon Pack

The bundled `file-icons` plugin includes **1,261 SVG icons** sourced from Material Icon Theme (MIT) and runs completely offline:

- Matches standard extensions (`.rs`, `.ts`, `.py`, `.pdf`, `.zip`).
- Matches compound extensions (`.test.tsx`, `.tar.gz`, `.d.ts`).
- Matches exact filenames (`package.json`, `Cargo.toml`, `Dockerfile`, `.gitignore`).
- Guesses folder icons from descriptive names such as *Wedding Photos*, *Client Invoices*, or *Game Saves*.
- Adapts light/dark icon variants to your active theme mode.

## How to Toggle

1. Open **Settings** from the toolbar gear icon.
2. Scroll to **Plugins**.
3. Toggle **File Icons** off to fall back to minimal monochrome line icons (native Windows executable icons still load when running on Windows).

> Note: The in-memory icon cache keys by path and size bucket, so if an executable's embedded icon changes on disk during the same session, restart WinFinder to refresh it.
