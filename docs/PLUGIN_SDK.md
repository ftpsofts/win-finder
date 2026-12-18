# WinFinder — Plugin SDK Specification

> **Status:** LOCKED (Phase 1)  
> **Package:** `@winfinder/plugin-sdk` (`packages/plugin-sdk`)  
> **Protocols:** `wf-plugin://` (JS/TS UI Plugins) · JSON-RPC 2.0 stdio / Named Pipe (Native Sidecar `.exe` Plugins)

---

## 1. Plugin Types

WinFinder supports two cleanly isolated plugin architectures sharing one manifest schema:

1. **JS/TS UI Plugin (`"kind": "ui"`):**
   - Loaded as an ES module from `wf-plugin://<plugin-id>/<entry>`.
   - Extends Context Menus, Quick Look previewers, Command actions, and Status/Info metadata widgets.
   - Wrapped in React Error Boundaries; a crashing or malformed plugin NEVER breaks the host app.
2. **Native Sidecar Plugin (`"kind": "native-sidecar"`):**
   - Out-of-process executable (e.g., `plugins/win32-shell-bridge`).
   - Communicates via JSON-RPC 2.0 over newline-delimited stdio (default) or Windows Named Pipe (`\\.\pipe\winfinder-<pid>-<nonce>`).
   - Managed by the Rust Sidecar Supervisor with heartbeat monitoring, automatic backoff restart, and circuit-breaker isolation.

---

## 2. `manifest.json` JSON Schema (Draft 2020-12)

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://ftpsofts.com/schemas/winfinder/plugin.v1.json",
  "title": "WinFinder Plugin Manifest",
  "type": "object",
  "additionalProperties": false,
  "required": ["id", "name", "version", "apiVersion", "kind", "author", "capabilities"],
  "properties": {
    "id": {
      "type": "string",
      "pattern": "^[a-z0-9][a-z0-9-_]{1,63}$"
    },
    "name": { "type": "string", "minLength": 1, "maxLength": 64 },
    "version": {
      "type": "string",
      "pattern": "^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)(-[0-9A-Za-z.-]+)?$"
    },
    "apiVersion": { "const": "1.0" },
    "kind": { "enum": ["ui", "native-sidecar"] },
    "author": { "type": "string", "minLength": 1, "maxLength": 128 },
    "description": { "type": "string", "maxLength": 512 },
    "license": { "type": "string", "default": "Apache-2.0" },
    "homepage": { "type": "string", "format": "uri" },
    "entry": {
      "type": "string",
      "pattern": "^(?!/)(?!.*\\.\\.)[a-zA-Z0-9._/-]+\\.(js|mjs)$",
      "description": "Required when kind == 'ui'. Relative ES module entry point."
    },
    "sidecar": {
      "type": "object",
      "additionalProperties": false,
      "required": ["executables", "transport"],
      "properties": {
        "executables": {
          "type": "object",
          "additionalProperties": false,
          "properties": {
            "windows-x64": { "type": "string", "pattern": "^(?!/)(?!.*\\.\\.)[a-zA-Z0-9._/-]+\\.exe$" },
            "windows-arm64": { "type": "string", "pattern": "^(?!/)(?!.*\\.\\.)[a-zA-Z0-9._/-]+\\.exe$" },
            "linux-x64": { "type": "string", "pattern": "^(?!/)(?!.*\\.\\.)[a-zA-Z0-9._/-]+$" }
          }
        },
        "transport": { "enum": ["stdio", "named-pipe"] },
        "args": {
          "type": "array",
          "items": { "type": "string", "maxLength": 128 },
          "default": []
        },
        "startupTimeoutMs": { "type": "integer", "minimum": 500, "maximum": 15000, "default": 5000 },
        "requestTimeoutMs": { "type": "integer", "minimum": 500, "maximum": 60000, "default": 10000 }
      }
    },
    "capabilities": {
      "type": "array",
      "uniqueItems": true,
      "items": {
        "enum": [
          "fs:read",
          "fs:write",
          "context-menu",
          "quicklook",
          "metadata:tags",
          "shell:native",
          "ui:notify",
          "ui:panel"
        ]
      }
    },
    "contributes": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "contextMenuItems": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["id", "label"],
            "properties": {
              "id": { "type": "string", "pattern": "^[a-z0-9][a-z0-9-_.:]{1,63}$" },
              "label": { "type": "string", "minLength": 1, "maxLength": 64 },
              "extensions": { "type": "array", "items": { "type": "string" } },
              "allowDirectories": { "type": "boolean", "default": true },
              "allowMultiple": { "type": "boolean", "default": true }
            }
          }
        },
        "quickLookExtensions": {
          "type": "array",
          "items": { "type": "string", "pattern": "^\\.[a-z0-9]+$" }
        }
      }
    }
  },
  "allOf": [
    {
      "if": { "properties": { "kind": { "const": "ui" } } },
      "then": { "required": ["entry"] }
    },
    {
      "if": { "properties": { "kind": { "const": "native-sidecar" } } },
      "then": { "required": ["sidecar"] }
    }
  ]
}
```

---

## 3. Sandbox, CSP & Isolation Rules (`wf-plugin://`)

1. **Strict Path Sanitization:** Rust protocol handler rejects `..`, `.`, backslashes, NUL bytes, drive letters, percent-encoded bypasses, and symlinks escaping `<plugin-root>`.
2. **CSP Enforcement:**
   - `default-src 'none'`
   - `script-src wf-plugin:` (no inline `<script>`, no `eval`, no `new Function`, no external CDNs)
   - `style-src 'unsafe-inline' wf-plugin:`
   - `img-src wf-plugin: data:`
   - `connect-src 'none'` (plugins talk to the OS/core exclusively via the host `PluginContext` API)
3. **React Error Boundary Isolation:** Every plugin-contributed Quick Look renderer and panel mounts inside a dedicated `<PluginErrorBoundary pluginId={id}>`. If rendering throws, only that plugin's surface displays a compact fallback card with error details and a "Disable Plugin" button.
4. **Lifecycle Timeout Guards:** `onLoad`, `onActivate`, `getContextMenuItems`, and `onCommand` calls run inside guarded async wrappers. Uncaught rejections are logged and isolated per plugin ID; they never crash the host React tree or corrupt file navigation.
5. **Capability Checking:** `PluginContext` checks manifest `capabilities` before exposing any host method (e.g., calling `ctx.notify(...)` without `ui:notify` rejects with `PermissionDenied`).

---

## 4. JS/TS UI Plugin Lifecycle Hooks

```ts
export interface WinFinderPlugin {
  /** Called once after module import and manifest validation. */
  onLoad?(ctx: PluginContext): Promise<void> | void;

  /** Called when the plugin becomes active in a session. */
  onActivate?(ctx: PluginContext): Promise<void> | void;

  /** Called when user selection changes in the active tab. */
  onSelectionChange?(entries: readonly FileEntry[], ctx: PluginContext): void;

  /** Called after a directory successfully loads. */
  onDirectoryOpen?(path: string, ctx: PluginContext): void;

  /** Contributes dynamic context menu items for the current selection. */
  getContextMenuItems?(
    entries: readonly FileEntry[],
    ctx: PluginContext,
  ): Promise<PluginMenuItem[]> | PluginMenuItem[];

  /** Handles invocation of a contributed context menu item. */
  onCommand?(
    commandId: string,
    entries: readonly FileEntry[],
    ctx: PluginContext,
  ): Promise<void> | void;

  /** Returns true if this plugin can render a custom Quick Look preview for `entry`. */
  canPreview?(entry: FileEntry): boolean;

  /** Renders custom Quick Look preview content (returned as a safe descriptor or React element). */
  renderQuickLook?(entry: FileEntry, ctx: PluginContext): QuickLookPreviewResult;

  /** Called when disabled or before hot reload. */
  onDeactivate?(): Promise<void> | void;
  onUnload?(): Promise<void> | void;
}
```

### `PluginContext` API
- `pluginId: string`
- `notify(options: { title: string; body: string; level: 'info' | 'warning' | 'error' }): void` *(requires `ui:notify`)*
- `readTextFile(path: string, maxBytes?: number): Promise<string>` *(requires `fs:read`)*
- `stat(path: string): Promise<FileEntry>` *(requires `fs:read`)*
- `setTags(paths: string[], tags: string[]): Promise<void>` *(requires `metadata:tags`)*
- `log(level: 'debug' | 'info' | 'warn' | 'error', message: string): void`

---

## 5. Native Sidecar Crash-Recovery Contract

The Rust `SidecarSupervisor` enforces deterministic resilience for all native sidecar plugins (including `win32-shell-bridge`):

1. **Startup & Handshake:** Spawns process with piped stdio (or Named Pipe args). Expects `wf/initialize` response within `startupTimeoutMs` (default `5,000 ms`).
2. **In-Flight Tracking:** Every pending JSON-RPC call is registered by numeric `id`. If the sidecar exits unexpectedly, every in-flight request fails immediately with `FsError::SidecarUnavailable { restarting: true }` — zero hung promises.
3. **Exponential Backoff Restart:**
   - Attempt 1: `250 ms`
   - Attempt 2: `500 ms`
   - Attempt 3: `1,000 ms`
   - Attempt 4: `2,000 ms`
   - Attempt 5: `4,000 ms`
4. **Circuit Breaker:** If the sidecar crashes **5 times within a 30-second sliding window**, the supervisor transitions to `State::CircuitOpen`:
   - Stops auto-restarting to avoid CPU/fork loops.
   - Emits `plugin://sidecar-status` event to the UI (`{ pluginId, state: 'circuit-open', lastError }`).
   - Core file operations gracefully degrade to the built-in cross-platform FS layer where possible while offering a manual "Restart Shell Bridge" action.
   - A successful run exceeding 60 seconds resets the crash counter.
5. **Graceful Shutdown:** On app exit, supervisor sends `wf/shutdown`, waits up to `1,500 ms`, then terminates the child process cleanly so no orphan `.exe` processes remain.
6. **Heartbeat:** Sends `wf/ping` every `15 s` when idle; 2 consecutive missed pings trigger a controlled restart.

---

## 6. Reference Plugins in Monorepo
- `plugins/win32-shell-bridge` — Core native sidecar (`kind: "native-sidecar"`), Win32/COM shell integration on Windows, clean contract stubs on Linux.
- `plugins/linux-fs-fallback` — Built-in POSIX `FsProvider` crate for Ubuntu Linux parity.
- `plugins/sample-hello-plugin` — Reference JS/TS UI plugin (`kind: "ui"`) adding a context menu action + custom Quick Look previewer (implemented in M5).
