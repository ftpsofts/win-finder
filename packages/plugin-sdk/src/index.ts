import type { ColorTag, FileEntry } from '@winfinder/shared-types';

export type PluginKind = 'ui' | 'native-sidecar';

export type PluginCapability =
  | 'fs:read'
  | 'fs:write'
  | 'context-menu'
  | 'quicklook'
  | 'metadata:tags'
  | 'shell:native'
  | 'ui:notify'
  | 'ui:panel';

export interface PluginMenuContribution {
  id: string;
  label: string;
  extensions?: string[];
  allowDirectories?: boolean;
  allowMultiple?: boolean;
}

export interface PluginSidecarConfig {
  executables: {
    'windows-x64'?: string;
    'windows-arm64'?: string;
    'linux-x64'?: string;
  };
  transport: 'stdio' | 'named-pipe';
  args?: string[];
  startupTimeoutMs?: number;
  requestTimeoutMs?: number;
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  apiVersion: '1.0';
  kind: PluginKind;
  author: string;
  description?: string;
  license?: string;
  homepage?: string;
  entry?: string;
  sidecar?: PluginSidecarConfig;
  capabilities: PluginCapability[];
  contributes?: {
    contextMenuItems?: PluginMenuContribution[];
    quickLookExtensions?: string[];
  };
}

export interface PluginMenuItem {
  id: string;
  label: string;
  enabled?: boolean;
  danger?: boolean;
}

export interface QuickLookTextDescriptor {
  kind: 'text';
  title: string;
  subtitle?: string;
  body: string;
  badge?: string;
}

export interface QuickLookKvDescriptor {
  kind: 'kv';
  title: string;
  subtitle?: string;
  rows: Array<{ key: string; value: string }>;
  badge?: string;
}

export type QuickLookPreviewDescriptor = QuickLookTextDescriptor | QuickLookKvDescriptor;

export interface PluginNotifyOptions {
  title: string;
  body: string;
  level: 'info' | 'warning' | 'error';
}

export interface PluginContext {
  readonly pluginId: string;
  readonly capabilities: ReadonlySet<PluginCapability>;
  notify(options: PluginNotifyOptions): void;
  readTextFile(path: string, maxBytes?: number): Promise<string>;
  stat(path: string): Promise<FileEntry>;
  setTags(paths: string[], tags: ColorTag[]): Promise<void>;
  log(level: 'debug' | 'info' | 'warn' | 'error', message: string): void;
}

export interface WinFinderPlugin {
  onLoad?(ctx: PluginContext): Promise<void> | void;
  onActivate?(ctx: PluginContext): Promise<void> | void;
  onSelectionChange?(entries: readonly FileEntry[], ctx: PluginContext): void;
  onDirectoryOpen?(path: string, ctx: PluginContext): void;
  getContextMenuItems?(
    entries: readonly FileEntry[],
    ctx: PluginContext,
  ): Promise<PluginMenuItem[]> | PluginMenuItem[];
  onCommand?(
    commandId: string,
    entries: readonly FileEntry[],
    ctx: PluginContext,
  ): Promise<void> | void;
  canPreview?(entry: FileEntry): boolean;
  renderQuickLook?(
    entry: FileEntry,
    ctx: PluginContext,
  ): Promise<QuickLookPreviewDescriptor> | QuickLookPreviewDescriptor;
  onDeactivate?(): Promise<void> | void;
  onUnload?(): Promise<void> | void;
}

export interface PluginValidationResult {
  valid: boolean;
  errors: string[];
}

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: number;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse<T = unknown> {
  jsonrpc: '2.0';
  id: number | null;
  result?: T;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export const PLUGIN_CSP_HEADER =
  "default-src 'none'; script-src wf-plugin:; style-src 'unsafe-inline' wf-plugin:; img-src wf-plugin: data:; connect-src 'none'";

const VALID_ID = /^[a-z0-9][a-z0-9-_]{1,63}$/;
const VALID_SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?$/;
const VALID_CAPS = new Set<string>([
  'fs:read',
  'fs:write',
  'context-menu',
  'quicklook',
  'metadata:tags',
  'shell:native',
  'ui:notify',
  'ui:panel',
]);
const VALID_ENTRY = /^(?!\/)(?!.*\.\.)[a-zA-Z0-9._/-]+\.(js|mjs)$/;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function validatePluginManifest(input: unknown): PluginValidationResult {
  const errors: string[] = [];
  if (!isRecord(input)) {
    return { valid: false, errors: ['Plugin manifest must be a JSON object'] };
  }
  if (typeof input.id !== 'string' || !VALID_ID.test(input.id)) {
    errors.push('id must match ^[a-z0-9][a-z0-9-_]{1,63}$');
  }
  if (typeof input.name !== 'string' || input.name.trim().length === 0 || input.name.length > 64) {
    errors.push('name must be a non-empty string up to 64 characters');
  }
  if (typeof input.version !== 'string' || !VALID_SEMVER.test(input.version)) {
    errors.push('version must be a valid SemVer string');
  }
  if (input.apiVersion !== '1.0') {
    errors.push('apiVersion must be "1.0"');
  }
  if (input.kind !== 'ui' && input.kind !== 'native-sidecar') {
    errors.push('kind must be "ui" or "native-sidecar"');
  }
  if (typeof input.author !== 'string' || input.author.trim().length === 0) {
    errors.push('author must be a non-empty string');
  }
  if (!Array.isArray(input.capabilities)) {
    errors.push('capabilities must be an array');
  } else {
    const seen = new Set<string>();
    for (const c of input.capabilities) {
      if (typeof c !== 'string' || !VALID_CAPS.has(c)) {
        errors.push(`Unknown capability: "${String(c)}"`);
      } else if (seen.has(c)) {
        errors.push(`Duplicate capability: "${c}"`);
      } else {
        seen.add(c);
      }
    }
  }
  if (input.kind === 'ui') {
    if (typeof input.entry !== 'string' || !VALID_ENTRY.test(input.entry) || input.entry.includes('\\')) {
      errors.push('ui plugin requires a safe relative JS/MJS entry path');
    }
  }
  if (input.kind === 'native-sidecar') {
    if (!isRecord(input.sidecar)) {
      errors.push('native-sidecar plugin requires a sidecar configuration object');
    } else {
      if (input.sidecar.transport !== 'stdio' && input.sidecar.transport !== 'named-pipe') {
        errors.push('sidecar.transport must be "stdio" or "named-pipe"');
      }
      if (!isRecord(input.sidecar.executables) || Object.keys(input.sidecar.executables).length === 0) {
        errors.push('sidecar.executables must specify at least one platform executable');
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export function sanitizePluginAssetPath(rawPath: string): string | null {
  if (!rawPath || rawPath.includes('\0') || rawPath.includes('\\')) return null;
  if (/^[a-zA-Z]:/.test(rawPath) || rawPath.startsWith('/')) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\') || decoded.startsWith('/') || /^[a-zA-Z]:/.test(decoded)) {
    return null;
  }
  const parts = decoded.split('/');
  if (parts.length === 0) return null;
  for (const seg of parts) {
    if (seg === '' || seg === '.' || seg === '..') return null;
  }
  return parts.join('/');
}

export function createCapabilityGuardedContext(
  manifest: PluginManifest,
  host: {
    notify(options: PluginNotifyOptions): void;
    readTextFile(path: string, maxBytes?: number): Promise<string>;
    stat(path: string): Promise<FileEntry>;
    setTags(paths: string[], tags: ColorTag[]): Promise<void>;
    log(pluginId: string, level: 'debug' | 'info' | 'warn' | 'error', message: string): void;
  },
): PluginContext {
  const caps = new Set<PluginCapability>(manifest.capabilities);
  const requireCap = (cap: PluginCapability) => {
    if (!caps.has(cap)) {
      throw new Error(`Plugin "${manifest.id}" lacks required capability "${cap}"`);
    }
  };
  return {
    pluginId: manifest.id,
    capabilities: caps,
    notify(options) {
      requireCap('ui:notify');
      host.notify(options);
    },
    readTextFile(path, maxBytes) {
      requireCap('fs:read');
      return host.readTextFile(path, maxBytes);
    },
    stat(path) {
      requireCap('fs:read');
      return host.stat(path);
    },
    setTags(paths, tags) {
      requireCap('metadata:tags');
      return host.setTags(paths, tags);
    },
    log(level, message) {
      host.log(manifest.id, level, message);
    },
  };
}
