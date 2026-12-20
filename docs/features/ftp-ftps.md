# FTP and FTPS Client Plugin

[Back to README](../../README.md)

The bundled `ftp-client` plugin adds a full dual-pane FTP and FTPS workspace directly inside WinFinder, built in pure Rust (`suppaftp` + `rustls` with `ring`) so there are no external binaries or OpenSSL installs required.

```mermaid
flowchart LR
    UI["FTP / FTPS Workspace<br/>Sites · Browser · Sync · Queue"]
    Core["winfinder-ftp-client<br/>(suppaftp + rustls)"]
    TLS["TLS Layer<br/>System + Mozilla roots<br/>or pinned SHA-256 cert"]
    Server["FTP / FTPS Server<br/>Plain · Explicit · Implicit"]

    UI --> Core --> TLS --> Server
```

```text
+----------------------------------------------------------------------+
|  FTP / FTPS Client             [Sites | Browser | Sync | Queue (2)]  |
+----------------------------------------------------------------------+
|  Local: C:\Projects\site          |  Remote: /public_html     [^][+] |
|  [dir] assets            [↑]      |  [dir] css          0755  [↓][#] |
|  [txt] index.html  4.2KB [↑]      |  [txt] .htaccess    0644  [✎][↓] |
+----------------------------------------------------------------------+
|  Queue: ↑ index.html  100%  1.4 MB/s                                 |
|  Log:   [CMD] USER deploy   [CMD] PASS ********   [RESP] 230 OK      |
+----------------------------------------------------------------------+
```

## Capabilities

- **Site Manager:** Save, search, edit, group, and delete server profiles. Profiles are stored atomically in JSON; passwords stay in memory for the current session only and are never written to disk.
- **Encryption modes:** Plain FTP, **Explicit FTPS** (`AUTH TLS`, default port 21), and **Implicit FTPS** (default port 990). Validates certificates against OS native and Mozilla CA roots, supports pinning a specific SHA-256 leaf fingerprint, and offers an explicit opt-in toggle for self-signed servers.
- **Protocol compatibility:** Extended Passive (`EPSV`) and Passive (`PASV`) modes with NAT workaround, UTF-8 negotiation (`OPTS UTF8 ON`), automatic `FEAT` probing, and **Auto / Binary / ASCII** transfer types.
- **Resilient directory parsing:** Prefers `MLSD` (RFC 3659) and falls back automatically to `LIST`, parsing Unix listings (including filenames with spaces and symlinks) as well as DOS/IIS listings.
- **Safe transfers:** Recursive folder uploads and downloads, conflict handling (**Overwrite**, **Resume** via `REST`, **Skip**, or **Keep Both**), **atomic uploads** (writes to `.wfpart` temp file, then renames into place), cancellation, and exponential backoff retries with automatic reconnect.
- **Remote tools:** Recursive mkdir and delete, rename, `SITE CHMOD` octal permissions editor, inline remote text editor, **Local vs Remote directory comparison (Sync)**, raw FTP command console, and a sanitized transcript (`PASS` and `ACCT` commands are masked as `********`).

## How to Use

### Connect to a server

1. Click **FTP / FTPS** under **Remote** in the left sidebar (or right-click any local file/folder and select **Upload via FTP / FTPS**).
2. In the **Sites** tab, fill in host, port, encryption mode, username, and session password.
3. Optionally click **Save Site** to keep the connection settings for next time (the password is not saved).
4. Click **Connect**. The workspace switches to the **Browser** tab once authenticated.

### Transfer and manage files

- **Upload:** Click the upload arrow next to any local file or folder in the left pane, or use the queued banner if you opened the panel from a right-click selection.
- **Download:** Click the download arrow next to any remote file or folder in the right pane.
- **Edit remote text:** Click the pencil icon on a text file to open the built-in editor and save directly back to the server.
- **Permissions:** Click `#` on a remote item and enter an octal mode such as `0644` or `0755`.
- **Compare directories:** Switch to **Sync** and click **Compare Now** to view `onlyLocal`, `onlyRemote`, `sizeMismatch`, `localNewer`, `remoteNewer`, and `same` entries with one-click upload/download.
- **Raw commands & logs:** Open **Queue** to watch live transfer progress, speed, and the sanitized command transcript, or send raw commands such as `SYST`, `STAT`, or `FEAT`.

## Notes and Limits

- Passwords are kept only in memory (zeroized on disconnect) and must be re-entered after restarting WinFinder.
- You can disable the plugin anytime under **Settings → Plugins → FTP / FTPS Client**; the sidebar entry hides immediately.
- Directory comparison in **Sync** currently compares the active local and remote directory level (non-recursive).
