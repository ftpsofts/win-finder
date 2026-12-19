import type {
  AclSummary,
  ColorTag,
  ConflictStrategy,
  DirListing,
  FileEntry,
  FsChangeEvent,
  MetadataStore,
  NativeMenuItem,
  PdfEncryptOptions,
  PdfInfo,
  ReadDirOptions,
  SidecarStatusEvent,
  SystemInfo,
  ThumbnailPayload,
  TrashResult,
  VirtualFolder,
  VolumeInfo,
  ZipCompressOptions,
  ZipEntryInfo,
  ZipExtractOptions,
  ZipExtractReport,
  ZipInspectResult,
  ZipTestReport,
} from '@winfinder/shared-types';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { testBridge } from './testBridge';

export type CtxMenuItemPayload =
  | { kind: 'item'; id: string; label: string; danger?: boolean; disabled?: boolean }
  | { kind: 'sep'; id: string }
  | { kind: 'tags'; idPrefix: string; clearId: string };

export interface CtxMenuPayload {
  themeId: string;
  mode: 'light' | 'dark';
  items: CtxMenuItemPayload[];
}

export interface LaunchTarget {
  dir: string;
  selectPath?: string;
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export const wfClient = {
  async getSystemInfo(): Promise<SystemInfo> {
    if (!isTauriRuntime()) return testBridge.getSystemInfo();
    return invoke<SystemInfo>('wf_get_system_info');
  },

  async takeLaunchTarget(): Promise<LaunchTarget | null> {
    if (!isTauriRuntime()) return null;
    return invoke<LaunchTarget | null>('wf_take_launch_target');
  },

  async readDir(path: string, options: ReadDirOptions): Promise<DirListing> {
    if (!isTauriRuntime()) return testBridge.readDir(path, options);
    return invoke<DirListing>('wf_read_dir', { path, options });
  },

  async searchDir(
    root: string,
    query: string,
    includeHidden: boolean,
    tabId: string,
    requestId: number,
  ): Promise<FileEntry[]> {
    if (isTauriRuntime()) {
      return invoke<FileEntry[]>('wf_search_dir', {
        root,
        query,
        includeHidden,
        tabId,
        requestId,
      });
    }
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    const results: FileEntry[] = [];
    const queue: string[] = [root];
    const visited = new Set<string>();
    while (queue.length > 0 && results.length < 500) {
      const dir = queue.shift()!;
      if (visited.has(dir)) continue;
      visited.add(dir);
      const listing = await testBridge.readDir(dir, {
        tabId: `search:${tabId}`,
        requestId,
        includeHidden,
        includeSystem: false,
      });
      for (const entry of listing.entries) {
        if (entry.name.toLowerCase().includes(needle)) {
          results.push(entry);
          if (results.length >= 500) break;
        }
        if (entry.kind === 'directory') queue.push(entry.path);
      }
    }
    return results;
  },

  async cancelRequest(tabId: string, requestId?: number): Promise<boolean> {
    if (!isTauriRuntime()) return testBridge.cancelRequest(tabId, requestId);
    return invoke<boolean>('wf_cancel_request', { tabId, requestId });
  },

  async stat(path: string): Promise<FileEntry> {
    if (!isTauriRuntime()) return testBridge.stat(path);
    return invoke<FileEntry>('wf_stat', { path });
  },

  async listVolumes(): Promise<VolumeInfo[]> {
    if (!isTauriRuntime()) return testBridge.listVolumes();
    return invoke<VolumeInfo[]>('wf_list_volumes');
  },

  async listVirtualFolders(): Promise<VirtualFolder[]> {
    if (!isTauriRuntime()) return testBridge.listVirtualFolders();
    return invoke<VirtualFolder[]>('wf_list_virtual_folders');
  },

  async getThumbnail(path: string, sizePx: number): Promise<ThumbnailPayload | null> {
    if (!isTauriRuntime()) {
      const url = testBridge.getImageDataUrl(path);
      if (!url) return null;
      return {
        path,
        sizePx,
        mimeType: 'image/svg+xml',
        dataBase64: url.split(',')[1] ?? '',
        fromCache: true,
      };
    }
    return invoke<ThumbnailPayload | null>('wf_get_thumbnail', { path, sizePx });
  },

  async createDir(path: string): Promise<FileEntry> {
    if (!isTauriRuntime()) return testBridge.createDir(path);
    return invoke<FileEntry>('wf_create_dir', { path });
  },

  async createFile(path: string): Promise<FileEntry> {
    if (!isTauriRuntime()) return testBridge.createFile(path);
    return invoke<FileEntry>('wf_create_file', { path });
  },

  async rename(from: string, to: string): Promise<FileEntry> {
    if (!isTauriRuntime()) return testBridge.rename(from, to);
    return invoke<FileEntry>('wf_rename', { from, to });
  },

  async copy(from: string, to: string, strategy: ConflictStrategy): Promise<FileEntry> {
    if (!isTauriRuntime()) return testBridge.copy(from, to, strategy);
    return invoke<FileEntry>('wf_copy', { from, to, strategy });
  },

  async move(from: string, to: string, strategy: ConflictStrategy): Promise<FileEntry> {
    if (!isTauriRuntime()) return testBridge.move(from, to, strategy);
    return invoke<FileEntry>('wf_move', { from, to, strategy });
  },

  async trash(paths: string[]): Promise<TrashResult> {
    if (!isTauriRuntime()) return testBridge.trash(paths);
    return invoke<TrashResult>('wf_trash', { paths });
  },

  async deletePermanent(paths: string[]): Promise<void> {
    if (!isTauriRuntime()) {
      testBridge.deletePermanent(paths);
      return;
    }
    return invoke<void>('wf_delete_permanent', { paths });
  },

  async restoreTrash(items: string[]): Promise<void> {
    if (!isTauriRuntime()) {
      testBridge.restoreTrash(items);
      return;
    }
    return invoke<void>('wf_restore_trash', { items });
  },

  async emptyTrash(): Promise<void> {
    if (!isTauriRuntime()) {
      testBridge.emptyTrash();
      return;
    }
    return invoke<void>('wf_empty_trash');
  },

  async openDefault(path: string): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>('wf_open_default', { path });
  },

  async showProperties(path: string): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>('wf_show_properties', { path });
  },

  async getAclSummary(path: string): Promise<AclSummary> {
    if (!isTauriRuntime()) return testBridge.getAclSummary(path);
    return invoke<AclSummary>('wf_get_acl_summary', { path });
  },

  async getNativeContextMenu(paths: string[]): Promise<NativeMenuItem[]> {
    if (!isTauriRuntime()) return testBridge.getNativeContextMenu(paths);
    return invoke<NativeMenuItem[]>('wf_get_native_context_menu', { paths });
  },

  async invokeNativeContextMenu(paths: string[], verb: string): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>('wf_invoke_native_context_menu', { paths, verb });
  },

  async readTextPreview(path: string, maxBytes?: number): Promise<string> {
    if (!isTauriRuntime()) return testBridge.readTextPreview(path);
    return invoke<string>('wf_read_text_preview', { path, maxBytes });
  },

  async readBinaryBase64(path: string, maxBytes?: number): Promise<string> {
    if (!isTauriRuntime()) {
      const url = testBridge.getImageDataUrl(path);
      return url?.split(',')[1] ?? '';
    }
    return invoke<string>('wf_read_binary_base64', { path, maxBytes });
  },

  async zipList(zipPath: string): Promise<ZipEntryInfo[]> {
    if (!isTauriRuntime()) return testBridge.getZipList(zipPath);
    return invoke<ZipEntryInfo[]>('wf_zip_list', { zipPath });
  },

  async zipExtract(zipPath: string, destDir: string): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>('wf_zip_extract', { zipPath, destDir });
  },

  async zipCompress(sources: string[], outputZip: string): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>('wf_zip_compress', { sources, outputZip });
  },

  async zipInspect(zipPath: string): Promise<ZipInspectResult> {
    if (!isTauriRuntime()) {
      const entries = testBridge.getZipList(zipPath);
      return {
        path: zipPath,
        comment: '',
        entryCount: entries.length,
        totalUncompressed: entries.reduce((a, b) => a + b.sizeBytes, 0),
        totalCompressed: entries.reduce((a, b) => a + b.compressedBytes, 0),
        hasEncrypted: false,
        entries,
      };
    }
    return invoke<ZipInspectResult>('wf_zip_inspect', { zipPath });
  },

  async zipCompressWithOptions(sources: string[], options: ZipCompressOptions): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>('wf_zip_compress_with_options', { sources, options });
  },

  async zipExtractWithOptions(zipPath: string, options: ZipExtractOptions): Promise<ZipExtractReport> {
    if (!isTauriRuntime()) {
      return { extractedCount: 0, skippedCount: 0, renamedCount: 0, destDir: options.destDir };
    }
    return invoke<ZipExtractReport>('wf_zip_extract_with_options', { zipPath, options });
  },

  async zipTest(zipPath: string, password?: string): Promise<ZipTestReport> {
    if (!isTauriRuntime()) return { totalEntries: 0, okCount: 0, failedEntries: [] };
    return invoke<ZipTestReport>('wf_zip_test', { zipPath, password });
  },

  async pdfInfo(path: string): Promise<PdfInfo> {
    if (!isTauriRuntime()) return { path, encrypted: false, version: '1.7' };
    return invoke<PdfInfo>('wf_pdf_info', { path });
  },

  async pdfUnlockBase64(path: string, password: string): Promise<string> {
    if (!isTauriRuntime()) return '';
    return invoke<string>('wf_pdf_unlock_base64', { path, password });
  },

  async pdfSetPassword(options: PdfEncryptOptions): Promise<string> {
    if (!isTauriRuntime()) return options.outputPath ?? options.path;
    return invoke<string>('wf_pdf_set_password', { options });
  },

  async pdfRemovePassword(path: string, password: string, outputPath?: string): Promise<string> {
    if (!isTauriRuntime()) return outputPath ?? path;
    return invoke<string>('wf_pdf_remove_password', { path, password, outputPath });
  },

  async getMetadata(): Promise<MetadataStore> {
    if (!isTauriRuntime()) return testBridge.getMetadata();
    return invoke<MetadataStore>('wf_get_metadata');
  },

  async setTags(paths: string[], tags: ColorTag[]): Promise<MetadataStore> {
    if (!isTauriRuntime()) return testBridge.setTags(paths, tags);
    return invoke<MetadataStore>('wf_set_tags', { paths, tags });
  },

  async saveSettings(settings: Record<string, unknown>): Promise<void> {
    if (!isTauriRuntime()) {
      testBridge.saveSettings(settings);
      return;
    }
    return invoke<void>('wf_save_settings', { settings });
  },

  async loadSettings(): Promise<Record<string, unknown> | null> {
    if (!isTauriRuntime()) return testBridge.loadSettings();
    return invoke<Record<string, unknown> | null>('wf_load_settings');
  },

  async getSidecarStatus(): Promise<SidecarStatusEvent> {
    if (!isTauriRuntime()) {
      return { pluginId: 'win32-shell-bridge', state: 'ready', restartCount: 0 };
    }
    return invoke<SidecarStatusEvent>('wf_get_sidecar_status');
  },

  async openCtxMenu(
    payload: CtxMenuPayload,
    clientX: number,
    clientY: number,
    width: number,
    height: number,
  ): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>('wf_open_ctx_menu', { payload, clientX, clientY, width, height });
  },

  async updateCtxMenu(payload: CtxMenuPayload): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>('wf_update_ctx_menu', { payload });
  },

  async resizeCtxMenu(width: number, height: number): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>('wf_resize_ctx_menu', { width, height });
  },

  async getCtxMenuPayload(): Promise<CtxMenuPayload | null> {
    if (!isTauriRuntime()) return null;
    return invoke<CtxMenuPayload | null>('wf_get_ctx_menu_payload');
  },

  async selectCtxMenu(actionId: string | null): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>('wf_ctx_menu_select', { actionId });
  },

  async hideCtxMenu(): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>('wf_hide_ctx_menu');
  },

  async startWindowDrag(): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>('wf_start_window_drag');
  },

  async onCtxMenuOpen(handler: (payload: CtxMenuPayload) => void): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    return listen<CtxMenuPayload>('ctx-menu://open', (e) => handler(e.payload));
  },

  async onCtxMenuAction(handler: (actionId: string) => void): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    return listen<string>('ctx-menu://action', (e) => handler(e.payload));
  },

  async applyVibrancy(preference: string): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>('wf_apply_vibrancy', { preference });
  },

  async startOsDrag(paths: string[]): Promise<boolean> {
    if (!isTauriRuntime() || paths.length === 0) return false;
    return invoke<boolean>('wf_start_os_drag', { paths });
  },

  async onFsChanged(handler: (ev: FsChangeEvent) => void): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    return listen<FsChangeEvent>('fs://changed', (e) => handler(e.payload));
  },

  async onOpenTarget(handler: (target: LaunchTarget) => void): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    return listen<LaunchTarget>('app://open-target', (e) => handler(e.payload));
  },

  window: {
    async minimize() {
      if (!isTauriRuntime()) return;
      await getCurrentWindow().minimize();
    },
    async toggleMaximize(): Promise<boolean> {
      if (!isTauriRuntime()) return false;
      const win = getCurrentWindow();
      await win.toggleMaximize();
      return win.isMaximized();
    },
    async close() {
      if (!isTauriRuntime()) return;
      await getCurrentWindow().close();
    },
    async isFocused(): Promise<boolean> {
      if (!isTauriRuntime()) return document.hasFocus();
      return getCurrentWindow().isFocused();
    },
    async onFocusChange(cb: (focused: boolean) => void): Promise<() => void> {
      if (!isTauriRuntime()) {
        const onFocus = () => cb(true);
        const onBlur = () => cb(false);
        window.addEventListener('focus', onFocus);
        window.addEventListener('blur', onBlur);
        return () => {
          window.removeEventListener('focus', onFocus);
          window.removeEventListener('blur', onBlur);
        };
      }
      return getCurrentWindow().onFocusChanged((e) => cb(e.payload));
    },
  },
};
