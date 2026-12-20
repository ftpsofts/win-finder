# SSH and SFTP Client Plugin

[Back to README](../../README.md)

The bundled `ssh-client` plugin brings SSH host management, SFTP file transfers, remote command execution, local port forwarding, and Ed25519 key generation into WinFinder — built in pure Rust (`russh` + `russh-sftp` + `ring`) with no external OpenSSH runtime required.

```mermaid
flowchart LR
    UI["SSH / SFTP Workspace<br/>Hosts · SFTP · Terminal · Tunnels · Keys"]
    Verify["known_hosts Verifier<br/>SHA-256 TOFU · Mismatch Hard Block"]
    Core["winfinder-ssh-client<br/>(russh + russh-sftp)"]
    Server["SSH Server<br/>SFTP · Exec · Direct-TCPIP"]

    UI --> Core --> Verify --> Server
```

```text
+----------------------------------------------------------------------+
|  SSH / SFTP Client       [Hosts | SFTP | Terminal | Tunnels | Keys]  |
+----------------------------------------------------------------------+
|  Local: C:\Projects\app           |  Remote: /var/www/app     [^][+] |
|  [dir] dist              [↑]      |  [dir] releases     0755  [↓][#] |
|  [txt] .env.prod   1.1KB [↑]      |  [lnk] current -> v2      [↓][#] |
+----------------------------------------------------------------------+
|  Diff: 2 files differ   |   Upload: dist.tar.gz  100%  SHA256 OK     |
+----------------------------------------------------------------------+
```

## Capabilities

- **Host Manager & `~/.ssh/config` import:** Save, search, group, and edit SSH host profiles, or click **Import ~/.ssh/config** to pull existing hosts automatically (wildcard rules like `Host *` are skipped).
- **Host key verification (`known_hosts`):** Checks servers against both `~/.ssh/known_hosts` and WinFinder's managed `known_hosts` file using SHA-256 fingerprints.
  - Unknown hosts pause with a **Trust & Connect** fingerprint prompt (TOFU).
  - Changed/mismatched host keys are **hard-blocked** with a warning showing both the new and previous fingerprints.
- **Authentication:** Private key authentication (Ed25519, RSA, ECDSA, with optional passphrase) or password authentication. Secrets remain in session memory only and are never written to disk.
- **Dual-pane SFTP browser:** Navigate remote folders, inspect symlink targets, create folders recursively, rename, delete recursively, edit Unix permissions (`chmod` octal), edit remote text files, and compare local vs remote directories.
- **Safe transfers:** Recursive folder upload and download, conflict handling (**Overwrite**, **Resume**, **Skip**, **Keep Both**), **atomic `.wfpart` temp upload + rename**, cancellation, and optional **post-upload SHA-256 verification** via `sha256sum`.
- **Remote Command Terminal:** Run commands directly on the connected host with stdout, stderr, exit code, execution duration, timeout protection, <kbd>↑</kbd>/<kbd>↓</kbd> history, and one-click presets (`uname -a`, `df -h`, `free -h`, `uptime`, `ls -la`, `pwd`).
- **Local Port Forwarding (`-L`):** Forward a local port on `127.0.0.1` to any host and port reachable from the SSH server, with active tunnel listing and clean cancellation on disconnect.
- **Key Manager:** Discovers existing keys in `~/.ssh`, shows key types and SHA-256 fingerprints, copies `.pub` keys to the clipboard, and generates new **Ed25519** keypairs (with optional passphrase).

## How to Use

### Connect to a host

1. Click **SSH / SFTP** under **Remote** in the left sidebar (or right-click local items for **Upload via SSH / SFTP** or **Open SSH Terminal**).
2. In **Hosts**, either click **Import ~/.ssh/config** or enter host, port, username, and authentication details manually.
3. Choose a discovered key from the dropdown (or switch to **Password**).
4. Click **Connect**. On a first-time connection with strict verification enabled, inspect the SHA-256 fingerprint banner and click **Trust & Connect**.

### Generate a new SSH key

1. Open the **Keys** tab.
2. Enter a key filename (default `id_ed25519_winfinder`), an optional comment, and an optional passphrase.
3. Click **Generate**. The new keypair is saved inside `~/.ssh`, and you can click **Copy .pub** to paste it into a server's `authorized_keys`.

### Forward a local port

1. Connect to your host, then open **Tunnels**.
2. Enter **Local Port** (for example `8080`), **Remote Host** (`127.0.0.1`), and **Remote Port** (`5432` or `80`).
3. Click **Start Forward**. Stop it anytime from the active list or by disconnecting the session.

## Notes and Limits

- **Terminal** runs discrete `exec` commands rather than a full interactive PTY/xterm session, so interactive full-screen programs (like `vim` or `htop`) are not supported yet.
- Hashed OpenSSH `|1|` entries in `~/.ssh/known_hosts` are skipped during exact lookup.
- Only local port forwards (`-L`) are supported right now; remote (`-R`) and dynamic SOCKS tunnels are not yet included.
- You can disable the plugin anytime under **Settings → Plugins → SSH / SFTP Client**.
