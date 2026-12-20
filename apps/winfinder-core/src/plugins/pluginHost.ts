import {
  createCapabilityGuardedContext,
  validatePluginManifest,
  type PluginContext,
  type PluginManifest,
  type PluginMenuItem,
  type PluginNotifyOptions,
  type QuickLookPreviewDescriptor,
  type WinFinderPlugin,
} from '@winfinder/plugin-sdk';
import type { ColorTag, FileEntry } from '@winfinder/shared-types';
import { fileIconsManifest, fileIconsPlugin } from '@plugins/file-icons/src/index';
import { ftpClientManifest, ftpClientPlugin } from '@plugins/ftp-client/src/index';
import { sshClientManifest, sshClientPlugin } from '@plugins/ssh-client/src/index';

export interface LoadedPluginRecord {
  manifest: PluginManifest;
  instance: WinFinderPlugin;
  ctx: PluginContext;
  enabled: boolean;
  lastError?: string;
}

export interface MergedPluginMenuItem extends PluginMenuItem {
  pluginId: string;
  pluginName: string;
}

export interface PluginHostCallbacks {
  notify: (opts: PluginNotifyOptions) => void;
  readTextFile: (path: string, maxBytes?: number) => Promise<string>;
  stat: (path: string) => Promise<FileEntry>;
  setTags: (paths: string[], tags: ColorTag[]) => Promise<void>;
  log: (pluginId: string, level: 'debug' | 'info' | 'warn' | 'error', msg: string) => void;
}

/**
 * Loads validated built-in UI plugins into the isolated plugin host.
 * External JS/TS plugins are served at runtime via the sanitized `wf-plugin://` protocol.
 */
export function createBuiltinPluginRecords(
  callbacks: PluginHostCallbacks,
  disabledIds: Set<string>,
): LoadedPluginRecord[] {
  const records: LoadedPluginRecord[] = [];
  const rawList: Array<{ manifest: unknown; instance: WinFinderPlugin }> = [
    { manifest: fileIconsManifest, instance: fileIconsPlugin },
    { manifest: ftpClientManifest, instance: ftpClientPlugin },
    { manifest: sshClientManifest, instance: sshClientPlugin },
  ];

  for (const item of rawList) {
    const check = validatePluginManifest(item.manifest);
    if (!check.valid) continue;
    const manifest = item.manifest as PluginManifest;
    const ctx = createCapabilityGuardedContext(manifest, callbacks);
    const record: LoadedPluginRecord = {
      manifest,
      instance: item.instance,
      ctx,
      enabled: !disabledIds.has(manifest.id),
    };
    if (record.enabled && record.instance.onLoad) {
      try {
        void Promise.resolve(record.instance.onLoad(ctx)).catch((err) => {
          record.lastError = err instanceof Error ? err.message : String(err);
        });
      } catch (err) {
        record.lastError = err instanceof Error ? err.message : String(err);
      }
    }
    records.push(record);
  }
  return records;
}

export async function gatherPluginMenuItems(
  plugins: LoadedPluginRecord[],
  entries: FileEntry[],
): Promise<MergedPluginMenuItem[]> {
  const out: MergedPluginMenuItem[] = [];
  for (const p of plugins) {
    if (!p.enabled || !p.instance.getContextMenuItems) continue;
    try {
      const items = await Promise.resolve(p.instance.getContextMenuItems(entries, p.ctx));
      for (const item of items) {
        out.push({
          ...item,
          pluginId: p.manifest.id,
          pluginName: p.manifest.name,
        });
      }
    } catch (err) {
      p.lastError = err instanceof Error ? err.message : String(err);
    }
  }
  return out;
}

export async function runPluginCommand(
  plugins: LoadedPluginRecord[],
  pluginId: string,
  commandId: string,
  entries: FileEntry[],
): Promise<string | null> {
  const p = plugins.find((x) => x.manifest.id === pluginId && x.enabled);
  if (!p || !p.instance.onCommand) return null;
  try {
    await Promise.resolve(p.instance.onCommand(commandId, entries, p.ctx));
    return null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    p.lastError = msg;
    return msg;
  }
}

export async function resolvePluginQuickLook(
  plugins: LoadedPluginRecord[],
  entry: FileEntry,
): Promise<{ pluginId: string; pluginName: string; descriptor: QuickLookPreviewDescriptor } | null> {
  for (const p of plugins) {
    if (!p.enabled || !p.instance.canPreview || !p.instance.renderQuickLook) continue;
    try {
      if (p.instance.canPreview(entry)) {
        const descriptor = await Promise.resolve(p.instance.renderQuickLook(entry, p.ctx));
        return { pluginId: p.manifest.id, pluginName: p.manifest.name, descriptor };
      }
    } catch (err) {
      p.lastError = err instanceof Error ? err.message : String(err);
    }
  }
  return null;
}
