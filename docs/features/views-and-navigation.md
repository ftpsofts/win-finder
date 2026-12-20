# Views, Search, and Navigation

[Back to README](../../README.md)

WinFinder gives you four ways to look at the same folder, a recursive search bar that scans subdirectories, tabs, and a Trash view that keeps destructive actions explicit.

```text
+----------------------------------------------------------------------+
|  [o o o]  < >  Projects         [Icon | List | Column | Gallery]  Q  |
+----------------------------------------------------------------------+
|  [Home]  [Projects]  [Downloads]  [+]                                |
+----------------+-----------------------------------------------------+
| Favorites      |                                                     |
| Locations      |   Active view (virtualized for 50,000+ items)       |
| Remote         |   Double-click any file to open its default app     |
| Tags           |                                                     |
+----------------+-----------------------------------------------------+
| C: > Users > dev > Projects                    18 items · Windows    |
+----------------------------------------------------------------------+
```

## Four Views

Switch views from the toolbar pill or press <kbd>Ctrl</kbd>+<kbd>1</kbd> through <kbd>Ctrl</kbd>+<kbd>4</kbd>.

| View | Shortcut | Best for |
| :--- | :--- | :--- |
| Icon | <kbd>Ctrl</kbd>+<kbd>1</kbd> | Photos, folders, and visual scanning. Hold <kbd>Ctrl</kbd> + mouse wheel to resize icons from 56 px to 160 px. |
| List | <kbd>Ctrl</kbd>+<kbd>2</kbd> | Sorting by name, date, size, or kind, and expanding subfolders inline without leaving the current directory. |
| Column | <kbd>Ctrl</kbd>+<kbd>3</kbd> | Drilling through deep folder trees side by side with a detail and text preview pane on the right. |
| Gallery | <kbd>Ctrl</kbd>+<kbd>4</kbd> | Reviewing images and text files one at a time on a large stage above a horizontal filmstrip. |

Lists and grids are virtualized, so folders with 50,000+ items only render what fits on screen. Moving into another folder cancels any unfinished read from the previous one.

## Recursive Search

Click the Search field in the top-right corner of the toolbar (or press <kbd>Ctrl</kbd>+<kbd>F</kbd>) and type a partial name.

- Searches the current folder and all subdirectories (symlink loops are skipped).
- Runs after a short 150 ms pause and cancels the previous scan automatically if you keep typing.
- Respects your hidden-files toggle.
- Matches are shown right in your active view with full context menus, tags, and double-click opening.
- Opening a folder from search results, switching tabs, or pressing Back/Forward clears the search bar automatically so the next folder shows all of its items.
- Press <kbd>Esc</kbd> or click the clear button inside the field to return to the normal listing immediately.

> Search stops at 500 matches per query to keep large drives responsive.

## Everyday File Operations

- **Tabs:** Open a new tab with <kbd>Ctrl</kbd>+<kbd>T</kbd>, close with <kbd>Ctrl</kbd>+<kbd>W</kbd>, and drag tabs to reorder them.
- **Drag and drop:** Move items into folders inside WinFinder, or drag files straight out into browsers, editors, and other desktop apps.
- **Copy queue and conflicts:** When a copy or move collides with an existing file, choose **Replace**, **Skip**, or **Keep Both**.
- **Undo and redo:** Reverse recent file operations with <kbd>Ctrl</kbd>+<kbd>Z</kbd> and <kbd>Ctrl</kbd>+<kbd>Y</kbd> (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> in macOS keymap mode).
- **Batch rename:** Select multiple items and right-click for **Batch Rename**.
- **Hidden and system files:** Toggle visibility with <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>.</kbd> or <kbd>Ctrl</kbd>+<kbd>H</kbd>.
- **Color tags:** Right-click any item to apply color tags and filter by tag in the sidebar.

## Trash Workflow

When you open Trash from the sidebar:

- A top bar shows the item count and an **Empty Trash** button (disabled when Trash is already empty).
- Right-clicking an item shows only **Rename** (single item), **Copy**, **Cut**, **Restore**, and **Delete Permanently**. **Move to Trash**, tags, and shell extensions are hidden inside Trash.
- Right-clicking empty space inside Trash shows **Empty Trash** and **Refresh**.
- Pressing <kbd>Delete</kbd> inside Trash permanently deletes the selection instead of moving it to Trash again.

> Current limitation: **Restore** places items back into your home directory because WinFinder's Trash store does not yet record each file's original parent path.
