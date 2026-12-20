# Built-in ZIP and Unzip

[Back to README](../../README.md)

Create, inspect, test, and extract ZIP archives without installing a separate archiver.

```text
+-------------------------------------------------------------------+
|  Archive: release-assets.zip                          3 entries   |
|  [Search entries...]                  [Test Integrity]            |
+-------------------------------------------------------------------+
|  [x] app/config.json                  2.4 KB    Deflate           |
|  [x] app/assets/logo.svg              6.1 KB    Zstd              |
|  [ ] debug.log                       18.2 KB    Encrypted (AES)   |
+-------------------------------------------------------------------+
|  Extract to:  (•) Here   ( ) Subfolder   ( ) Custom path          |
|  Duplicates:  [Keep Both v]   [x] Keep folder structure           |
|  Password:    [•••••••••••••]                     [Extract]       |
+-------------------------------------------------------------------+
```

## Compressing Files and Folders

1. Select one or more files or folders.
2. Right-click and choose **Compress to ZIP**.
3. Pick your options:
   - **Method:** Deflate, Zstd, BZip2, or Store (no compression).
   - **Compression level:** 0 (fastest) through 9 (smallest).
   - **AES-256 password protection:** Optional password to encrypt archive contents.
   - **Exclude patterns:** Skip noisy folders like `node_modules, .git`.
   - **Root folder toggle:** Wrap items inside a parent folder or place them at the archive root.
   - **Archive comment:** Attach a short note inside the ZIP metadata.

For one-click archiving with defaults, choose **Quick Compress (.zip)** from the context menu.

## Browsing and Extracting

Double-click a `.zip` file (or right-click and choose **Open Archive / Extract**):

- Browse files inside the archive and search by name before extracting.
- Select only the specific entries you want instead of unpacking everything.
- Enter a password if the archive is encrypted.
- Choose where to unpack: **Here**, into a named **Subfolder**, or to a **Custom** directory.
- Handle existing files with **Replace**, **Skip**, or **Keep Both**.
- Preserve or flatten the folder structure.
- Run **Test Integrity** to verify every entry decompresses cleanly.

Quick right-click shortcuts are also available directly on `.zip` files: **Extract Here** and **Extract to "<name>\"**.
