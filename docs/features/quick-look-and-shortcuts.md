# Quick Look, Shortcuts, and Shell Integration

[Back to README](../../README.md)

Preview files without launching external apps, switch between Windows and macOS keymaps in one click, and integrate cleanly with Windows Explorer and third-party apps.

## Quick Look (<kbd>Space</kbd>)

Select any supported file and press <kbd>Space</kbd> to open an instant preview overlay. Press <kbd>Space</kbd> or <kbd>Esc</kbd> to close.

Supported formats:

- Images (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.svg`, `.bmp`, `.ico`, `.avif`)
- Video and audio (`.mp4`, `.mov`, `.webm`, `.mkv`, `.mp3`, `.wav`, `.flac`, `.ogg`, `.m4a`)
- PDFs (including encrypted PDFs with an inline password prompt)
- Code, JSON, Markdown, and plain text files

Single-clicking a media file in Icon or List view opens Quick Look after a brief 240 ms pause so double-clicking still opens the file directly in its default Windows application.

## Opening Files

Double-click any file in Icon, List, Column, or Gallery view to launch it with the OS default handler (via native `ShellExecuteW` on Windows — no flashing console window). Folders navigate in place, and `.zip` files open the built-in archive manager.

## Keymap Presets

Toggle between **Windows** (default) and **macOS** shortcuts from the status bar button or **Settings → Keyboard**.

| Action | Windows preset | macOS preset |
| :--- | :--- | :--- |
| Open file or folder | <kbd>Enter</kbd> | <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>O</kbd> or <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>↓</kbd> |
| Rename | <kbd>F2</kbd> | <kbd>Enter</kbd> or <kbd>F2</kbd> |
| Parent folder | <kbd>Alt</kbd>+<kbd>↑</kbd> or <kbd>Backspace</kbd> | <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>↑</kbd> |
| Back / Forward | <kbd>Alt</kbd>+<kbd>←</kbd> / <kbd>Alt</kbd>+<kbd>→</kbd> | <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>[</kbd> / <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>]</kbd> |
| Quick Look | <kbd>Space</kbd> | <kbd>Space</kbd> |
| Get Info | <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>I</kbd> or <kbd>Alt</kbd>+<kbd>Enter</kbd> | <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>I</kbd> |
| Refresh folder | <kbd>F5</kbd> or <kbd>Ctrl</kbd>+<kbd>R</kbd> | <kbd>F5</kbd> or <kbd>⌘</kbd>+<kbd>R</kbd> |
| Search (recursive) | <kbd>Ctrl</kbd>+<kbd>F</kbd> | <kbd>⌘</kbd>+<kbd>F</kbd> |
| Toggle hidden files | <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>.</kbd> or <kbd>Ctrl</kbd>+<kbd>H</kbd> | <kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>.</kbd> or <kbd>⌘</kbd>+<kbd>H</kbd> |
| Views (Icon / List / Column / Gallery) | <kbd>Ctrl</kbd>+<kbd>1</kbd>–<kbd>4</kbd> | <kbd>⌘</kbd>+<kbd>1</kbd>–<kbd>4</kbd> |
| New / Close tab | <kbd>Ctrl</kbd>+<kbd>T</kbd> / <kbd>Ctrl</kbd>+<kbd>W</kbd> | <kbd>⌘</kbd>+<kbd>T</kbd> / <kbd>⌘</kbd>+<kbd>W</kbd> |
| Move to Trash / Delete permanently | <kbd>Delete</kbd> / <kbd>Shift</kbd>+<kbd>Delete</kbd> | <kbd>⌘</kbd>+<kbd>Backspace</kbd> / <kbd>Shift</kbd>+<kbd>Delete</kbd> |
| Undo / Redo | <kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd> | <kbd>⌘</kbd>+<kbd>Z</kbd> / <kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> |

## Third-Party App & Shell Integration

- **Context menus:** Right-clicking any file or folder floats outside the main window bounds when near an edge and closes when clicking anywhere outside or pressing <kbd>Esc</kbd>. It includes Windows-registered app verbs (editors, terminals), *Show in File Explorer*, and *Windows Properties*.
- **Launch arguments:** Other apps can open WinFinder to a folder or highlight a specific file using:
  - A plain path (`C:\Projects\app`)
  - `/select,<path>` or `--select <path>`
  - A `file://` URL
- **Single-instance focus:** Launching WinFinder again forwards the target to the existing window instead of opening a duplicate.
