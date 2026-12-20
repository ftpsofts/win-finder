import { create } from 'zustand';
import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type ColorTag,
  type ConflictPrompt,
  type ConflictStrategy,
  type FileEntry,
  type MetadataStore,
  type SidecarStatusEvent,
  type SortDirection,
  type SortField,
  type SystemInfo,
  type TransferItem,
  type ViewMode,
  type VirtualFolder,
  type VolumeInfo,
} from '@winfinder/shared-types';
import type { ThemeManifest } from '@winfinder/theme-sdk';
import { wfClient, type LaunchTarget } from '../ipc/client';
import { applyActiveTheme, loadRegisteredThemes, resolveColorMode } from '../themes/registry';
import {
  createBuiltinPluginRecords,
  type LoadedPluginRecord,
} from '../plugins/pluginHost';
import { registerFtpPluginHandlers } from '@plugins/ftp-client/src/index';
import { registerSshPluginHandlers } from '@plugins/ssh-client/src/index';
import { basename, ICON_SIZE_MAX, ICON_SIZE_MIN, isFolderKind, joinPath, parentPath } from '../utils/format';

export interface TabState {
  id: string;
  path: string;
  title: string;
  history: string[];
  historyIndex: number;
  requestId: number;
  viewMode: ViewMode;
  sortField: SortField;
  sortDirection: SortDirection;
  searchQuery: string;
  activeTagFilter: ColorTag | null;
}

export interface ToastItem {
  id: string;
  title: string;
  body: string;
  level: 'info' | 'warning' | 'error';
  uacRecommended?: boolean;
}

export interface UndoEntry {
  id: string;
  label: string;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
}

export interface ContextMenuState {
  open: boolean;
  x: number;
  y: number;
  entries: FileEntry[];
  isBackground: boolean;
}

interface AppStoreState {
  initialized: boolean;
  systemInfo: SystemInfo | null;
  sidecarStatus: SidecarStatusEvent | null;
  focused: boolean;
  maximized: boolean;

  settings: AppSettings;
  metadata: MetadataStore;
  volumes: VolumeInfo[];
  virtualFolders: VirtualFolder[];

  themes: ThemeManifest[];
  activeTheme: ThemeManifest;
  plugins: LoadedPluginRecord[];

  tabs: TabState[];
  activeTabId: string;

  entries: FileEntry[];
  searchResults: FileEntry[] | null;
  searchLoading: boolean;
  loading: boolean;
  lastError: string | null;
  columnEntriesByPath: Record<string, FileEntry[]>;
  expandedListPaths: Record<string, FileEntry[]>;

  selectedPaths: string[];
  anchorPath: string | null;
  renamingPath: string | null;
  clipboard: { mode: 'copy' | 'cut'; paths: string[] } | null;

  transfers: TransferItem[];
  conflicts: ConflictPrompt[];
  conflictResolver: ((choice: { strategy: ConflictStrategy; applyToAll: boolean }) => void) | null;
  undoStack: UndoEntry[];
  redoStack: UndoEntry[];

  toasts: ToastItem[];
  contextMenu: ContextMenuState;
  quickLookEntry: FileEntry | null;
  getInfoEntry: FileEntry | null;
  batchRenameOpen: boolean;
  archiveModal: { mode: 'compress'; entries: FileEntry[] } | { mode: 'extract'; entry: FileEntry } | null;
  pdfPasswordEntry: FileEntry | null;
  aboutOpen: boolean;
  settingsOpen: boolean;
  ftpPanel: { open: boolean; localPaths?: string[] };
  sshPanel: { open: boolean; initialTab?: 'hosts' | 'browser' | 'terminal' | 'tunnels' | 'keys'; localPaths?: string[] };
  pathBarEditing: boolean;
  searchFocusNonce: number;

  // Actions
  init: () => Promise<void>;
  setFocused: (focused: boolean) => void;
  setMaximized: (maximized: boolean) => void;
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;

  // Tabs & Navigation
  createTab: (path?: string) => void;
  closeTab: (id: string) => void;
  selectTab: (id: string) => void;
  cycleTab: (delta: 1 | -1) => void;
  reorderTabs: (fromId: string, toId: string) => void;
  navigate: (path: string, tabId?: string) => Promise<void>;
  openTarget: (target: LaunchTarget) => Promise<void>;
  goBack: () => Promise<void>;
  goForward: () => Promise<void>;
  goParent: () => Promise<void>;
  refresh: () => Promise<void>;
  setViewMode: (mode: ViewMode) => void;
  setSort: (field: SortField, direction?: SortDirection) => void;
  setSearchQuery: (q: string) => void;
  setTagFilter: (tag: ColorTag | null) => void;
  loadSubfolderChildren: (path: string) => Promise<void>;
  toggleListExpand: (path: string) => Promise<void>;

  // Selection & Rename
  setSelection: (paths: string[], anchor?: string | null) => void;
  selectAll: () => void;
  startRename: (path: string) => void;
  cancelRename: () => void;
  commitRename: (fromPath: string, newName: string) => Promise<void>;

  // File Operations
  createNewFolder: () => Promise<void>;
  createNewFile: () => Promise<void>;
  copyToClipboard: (mode: 'copy' | 'cut', paths?: string[]) => void;
  pasteIntoCurrent: () => Promise<void>;
  trashSelected: (paths?: string[]) => Promise<void>;
  restoreFromTrash: (paths?: string[]) => Promise<void>;
  deletePermanentSelected: (paths?: string[]) => Promise<void>;
  emptyTrash: () => Promise<void>;
  moveEntriesToFolder: (sources: string[], destDir: string) => Promise<void>;
  commitBatchRename: (pairs: Array<{ entry: FileEntry; nextName: string }>) => Promise<void>;
  resolveConflict: (strategy: ConflictStrategy, applyToAll: boolean) => void;
  cancelTransfer: (id: string) => void;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  setTagsForPaths: (paths: string[], tags: ColorTag[]) => Promise<void>;

  // Theme & Settings
  switchTheme: (themeId: string) => void;
  setColorMode: (mode: AppSettings['colorMode']) => void;
  setKeymapPreset: (preset: AppSettings['keymapPreset']) => void;
  toggleHiddenFiles: () => Promise<void>;
  setIconSize: (size: number) => void;
  toggleSidebar: () => void;
  setSidebarWidth: (w: number) => void;
  togglePluginEnabled: (pluginId: string) => void;

  // Modals & Chrome
  openEntry: (entry: FileEntry) => void;
  openContextMenu: (x: number, y: number, entries: FileEntry[], isBackground: boolean) => void;
  closeContextMenu: () => void;
  setQuickLookEntry: (entry: FileEntry | null) => void;
  setGetInfoEntry: (entry: FileEntry | null) => void;
  setBatchRenameOpen: (open: boolean) => void;
  setArchiveModal: (modal: AppStoreState['archiveModal']) => void;
  setPdfPasswordEntry: (entry: FileEntry | null) => void;
  setAboutOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setFtpPanel: (panel: { open: boolean; localPaths?: string[] }) => void;
  setSshPanel: (panel: { open: boolean; initialTab?: 'hosts' | 'browser' | 'terminal' | 'tunnels' | 'keys'; localPaths?: string[] }) => void;
  setPathBarEditing: (editing: boolean) => void;
  requestSearchFocus: () => void;
}

const THEMES = loadRegisteredThemes();
const FALLBACK_THEME = THEMES[0]!;

function createTabObject(path: string, settings: AppSettings): TabState {
  return {
    id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    path,
    title: basename(path) || path,
    history: [path],
    historyIndex: 0,
    requestId: 0,
    viewMode: settings.defaultViewMode,
    sortField: 'name',
    sortDirection: 'asc',
    searchQuery: '',
    activeTagFilter: null,
  };
}

function getActiveTab(state: { tabs: TabState[]; activeTabId: string }): TabState {
  return state.tabs.find((t) => t.id === state.activeTabId) ?? state.tabs[0]!;
}

let unlistenFs: (() => void) | null = null;
let unlistenFocus: (() => void) | null = null;
let unlistenOpenTarget: (() => void) | null = null;
let iconSizePersistTimer: number | null = null;

function normalizePathKey(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

export const useAppStore = create<AppStoreState>((set, get) => {
  const initialSettings: AppSettings = { ...DEFAULT_APP_SETTINGS };
  const initialTab = createTabObject('C:\\Users\\Demo', initialSettings);

  const persistSettings = (next: AppSettings) => {
    void wfClient.saveSettings(next as unknown as Record<string, unknown>);
  };

  const applyThemeNow = (
    theme: ThemeManifest,
    settings: AppSettings,
    focused: boolean,
    maximized: boolean,
    syncVibrancy = false,
  ) => {
    const tier = get().systemInfo?.platformTier ?? 'win11';
    const mode = resolveColorMode(settings.colorMode, theme);
    applyActiveTheme(theme, mode, tier, focused, maximized);
    if (syncVibrancy && theme.layout.vibrancyPreference) {
      void wfClient.applyVibrancy(`${theme.layout.vibrancyPreference}-${mode}`);
    }
  };

  const pushUndo = (entry: UndoEntry) => {
    set((s) => ({
      undoStack: [...s.undoStack.slice(-49), entry],
      redoStack: [],
    }));
  };

  const performTransferItem = async (
    kind: 'copy' | 'move',
    sources: string[],
    destDir: string,
  ) => {
    if (sources.length === 0) return;
    const transferId = `tr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const totalBytes = sources.length * 1024;
    set((s) => ({
      transfers: [
        ...s.transfers,
        {
          id: transferId,
          kind,
          sources,
          destination: destDir,
          totalBytes,
          transferredBytes: 0,
          bytesPerSecond: 0,
          status: 'running',
          currentFile: basename(sources[0] ?? ''),
        },
      ],
    }));

    let applyAllStrategy: ConflictStrategy | null = null;
    const completedMoves: Array<{ from: string; to: string }> = [];
    const createdCopies: string[] = [];

    for (let i = 0; i < sources.length; i++) {
      const src = sources[i]!;
      const name = basename(src);
      const target = joinPath(destDir, name);
      const strategy: ConflictStrategy = applyAllStrategy ?? 'ask';

      set((s) => ({
        transfers: s.transfers.map((t) =>
          t.id === transferId ? { ...t, currentFile: name } : t,
        ),
      }));

      try {
        const res =
          kind === 'copy'
            ? await wfClient.copy(src, target, strategy)
            : await wfClient.move(src, target, strategy);
        if (kind === 'copy') createdCopies.push(res.path);
        else completedMoves.push({ from: src, to: res.path });
      } catch (err: unknown) {
        const fsErr = err as { code?: string; message?: string; uacRecommended?: boolean };
        if (fsErr?.code === 'conflict') {
          const destStat = await wfClient.stat(target).catch(() => null);
          const srcStat = await wfClient.stat(src).catch(() => null);
          const choice = await new Promise<{ strategy: ConflictStrategy; applyToAll: boolean }>(
            (resolve) => {
              set((s) => ({
                conflicts: [
                  ...s.conflicts,
                  {
                    id: `cf-${Date.now()}-${i}`,
                    sourcePath: src,
                    sourceName: name,
                    sourceSizeBytes: srcStat?.sizeBytes ?? 0,
                    sourceModifiedUnixMs: srcStat?.modifiedUnixMs ?? null,
                    destinationPath: target,
                    destinationSizeBytes: destStat?.sizeBytes ?? 0,
                    destinationModifiedUnixMs: destStat?.modifiedUnixMs ?? null,
                    remainingCount: sources.length - i - 1,
                  },
                ],
                conflictResolver: resolve,
                transfers: s.transfers.map((t) =>
                  t.id === transferId ? { ...t, status: 'awaitingConflict' } : t,
                ),
              }));
            },
          );
          if (choice.applyToAll) applyAllStrategy = choice.strategy;
          set((s) => ({
            transfers: s.transfers.map((t) =>
              t.id === transferId ? { ...t, status: 'running' } : t,
            ),
          }));
          if (choice.strategy !== 'skip') {
            const retry =
              kind === 'copy'
                ? await wfClient.copy(src, target, choice.strategy)
                : await wfClient.move(src, target, choice.strategy);
            if (kind === 'copy') createdCopies.push(retry.path);
            else completedMoves.push({ from: src, to: retry.path });
          }
        } else {
          get().pushToast({
            title: fsErr?.code === 'accessDenied' ? 'Access Denied' : `${kind === 'copy' ? 'Copy' : 'Move'} Failed`,
            body: fsErr?.message ?? String(err),
            level: 'error',
            uacRecommended: fsErr?.uacRecommended,
          });
          set((s) => ({
            transfers: s.transfers.map((t) =>
              t.id === transferId ? { ...t, status: 'failed', error: fsErr?.message ?? String(err) } : t,
            ),
          }));
          return;
        }
      }

      set((s) => ({
        transfers: s.transfers.map((t) =>
          t.id === transferId
            ? {
                ...t,
                transferredBytes: Math.round(((i + 1) / sources.length) * totalBytes),
                bytesPerSecond: 148_000_000,
              }
            : t,
        ),
      }));
    }

    set((s) => ({
      transfers: s.transfers.map((t) =>
        t.id === transferId ? { ...t, status: 'completed', transferredBytes: totalBytes } : t,
      ),
    }));

    if (kind === 'copy' && createdCopies.length > 0) {
      pushUndo({
        id: transferId,
        label: `Copy ${createdCopies.length} item(s)`,
        undo: async () => {
          await wfClient.trash(createdCopies);
          await get().refresh();
        },
        redo: async () => {
          for (const s of sources) {
            await wfClient.copy(s, joinPath(destDir, basename(s)), 'keepBoth');
          }
          await get().refresh();
        },
      });
    } else if (kind === 'move' && completedMoves.length > 0) {
      pushUndo({
        id: transferId,
        label: `Move ${completedMoves.length} item(s)`,
        undo: async () => {
          for (const m of completedMoves) {
            await wfClient.move(m.to, m.from, 'replace');
          }
          await get().refresh();
        },
        redo: async () => {
          for (const m of completedMoves) {
            await wfClient.move(m.from, m.to, 'replace');
          }
          await get().refresh();
        },
      });
    }

    await get().refresh();
    window.setTimeout(() => {
      set((s) => ({ transfers: s.transfers.filter((t) => t.id !== transferId || t.status !== 'completed') }));
    }, 3500);
  };

  let searchTimer: number | null = null;
  let searchSeq = 0;

  return {
    initialized: false,
    systemInfo: null,
    sidecarStatus: null,
    focused: true,
    maximized: false,

    settings: initialSettings,
    metadata: { tagsByPath: {}, favorites: [], recentPaths: [], columnWidths: {} },
    volumes: [],
    virtualFolders: [],

    themes: THEMES,
    activeTheme: FALLBACK_THEME,
    plugins: [],

    tabs: [initialTab],
    activeTabId: initialTab.id,

    entries: [],
    searchResults: null,
    searchLoading: false,
    loading: false,
    lastError: null,
    columnEntriesByPath: {},
    expandedListPaths: {},

    selectedPaths: [],
    anchorPath: null,
    renamingPath: null,
    clipboard: null,

    transfers: [],
    conflicts: [],
    conflictResolver: null,
    undoStack: [],
    redoStack: [],

    toasts: [],
    contextMenu: { open: false, x: 0, y: 0, entries: [], isBackground: false },
    quickLookEntry: null,
    getInfoEntry: null,
    batchRenameOpen: false,
    archiveModal: null,
    pdfPasswordEntry: null,
    aboutOpen: false,
    settingsOpen: false,
    ftpPanel: { open: false },
    sshPanel: { open: false },
    pathBarEditing: false,
    searchFocusNonce: 0,

    async init() {
      const [sys, savedSettings, meta, vols, vfolders, sidecar, launchTarget] = await Promise.all([
        wfClient.getSystemInfo(),
        wfClient.loadSettings(),
        wfClient.getMetadata(),
        wfClient.listVolumes(),
        wfClient.listVirtualFolders(),
        wfClient.getSidecarStatus(),
        wfClient.takeLaunchTarget(),
      ]);

      const mergedSettings: AppSettings = {
        ...DEFAULT_APP_SETTINGS,
        ...(savedSettings as Partial<AppSettings> | null),
      };
      const theme =
        THEMES.find((t) => t.id === mergedSettings.activeThemeId) ?? FALLBACK_THEME;

      const plugins = createBuiltinPluginRecords(
        {
          notify: (opts) => get().pushToast(opts),
          readTextFile: (path, maxBytes) => wfClient.readTextPreview(path, maxBytes),
          stat: (path) => wfClient.stat(path),
          setTags: async (paths, tags) => {
            await get().setTagsForPaths(paths, tags);
          },
          log: (_pluginId, _level, _msg) => {},
        },
        new Set(mergedSettings.disabledPluginIds),
      );

      registerFtpPluginHandlers({
        onOpenPanel: (localPaths) => set({ ftpPanel: { open: true, localPaths } }),
      });
      registerSshPluginHandlers({
        onOpenPanel: (opts) =>
          set({ sshPanel: { open: true, initialTab: opts?.tab, localPaths: opts?.localPaths } }),
      });

      const startPath = launchTarget?.dir || sys.homePath || 'C:\\Users\\Demo';
      const firstTab = createTabObject(startPath, mergedSettings);

      set({
        initialized: true,
        systemInfo: sys,
        sidecarStatus: sidecar,
        settings: mergedSettings,
        metadata: meta,
        volumes: vols,
        virtualFolders: vfolders,
        activeTheme: theme,
        plugins,
        tabs: [firstTab],
        activeTabId: firstTab.id,
      });

      applyThemeNow(theme, mergedSettings, true, false, true);
      await get().navigate(startPath, firstTab.id);
      if (launchTarget?.selectPath) {
        const want = normalizePathKey(launchTarget.selectPath);
        const match = get().entries.find((e) => normalizePathKey(e.path) === want)?.path;
        if (match) {
          set({ selectedPaths: [match], anchorPath: match });
          requestAnimationFrame(() => {
            document.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
          });
        }
      }

      if (!unlistenFs) {
        unlistenFs = await wfClient.onFsChanged((ev) => {
          const active = getActiveTab(get());
          if (ev.path === active.path) {
            void get().refresh();
          }
        });
      }
      if (!unlistenFocus) {
        unlistenFocus = await wfClient.window.onFocusChange((focused) => {
          get().setFocused(focused);
        });
      }
      if (!unlistenOpenTarget) {
        unlistenOpenTarget = await wfClient.onOpenTarget((target) => {
          void get().openTarget(target);
        });
      }
    },

    setFocused(focused) {
      set({ focused });
      const { activeTheme, settings, maximized } = get();
      applyThemeNow(activeTheme, settings, focused, maximized);
    },

    setMaximized(maximized) {
      set({ maximized });
      const { activeTheme, settings, focused } = get();
      applyThemeNow(activeTheme, settings, focused, maximized);
    },

    pushToast(toast) {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      set((s) => ({ toasts: [...s.toasts.slice(-4), { ...toast, id }] }));
      window.setTimeout(() => get().dismissToast(id), 4500);
    },

    dismissToast(id) {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    },

    createTab(path) {
      const state = get();
      const target = path ?? getActiveTab(state).path;
      const tab = createTabObject(target, state.settings);
      set({ tabs: [...state.tabs, tab], activeTabId: tab.id, selectedPaths: [] });
      void get().navigate(target, tab.id);
    },

    closeTab(id) {
      const state = get();
      if (state.tabs.length <= 1) return;
      const idx = state.tabs.findIndex((t) => t.id === id);
      const nextTabs = state.tabs.filter((t) => t.id !== id);
      const nextActive =
        state.activeTabId === id
          ? (nextTabs[Math.max(0, idx - 1)]?.id ?? nextTabs[0]!.id)
          : state.activeTabId;
      set({ tabs: nextTabs, activeTabId: nextActive, selectedPaths: [] });
      const tab = nextTabs.find((t) => t.id === nextActive);
      if (tab) void get().navigate(tab.path, tab.id);
    },

    selectTab(id) {
      const tab = get().tabs.find((t) => t.id === id);
      if (!tab) return;
      set({ activeTabId: id, selectedPaths: [], renamingPath: null });
      void get().navigate(tab.path, id);
    },

    cycleTab(delta) {
      const { tabs, activeTabId } = get();
      if (tabs.length < 2) return;
      const idx = tabs.findIndex((t) => t.id === activeTabId);
      const next = (idx + delta + tabs.length) % tabs.length;
      get().selectTab(tabs[next]!.id);
    },

    reorderTabs(fromId, toId) {
      if (fromId === toId) return;
      set((s) => {
        const list = [...s.tabs];
        const fromIdx = list.findIndex((t) => t.id === fromId);
        const toIdx = list.findIndex((t) => t.id === toId);
        if (fromIdx < 0 || toIdx < 0) return s;
        const [moved] = list.splice(fromIdx, 1);
        list.splice(toIdx, 0, moved!);
        return { tabs: list };
      });
    },

    async navigate(path, tabId) {
      const state = get();
      const targetTabId = tabId ?? state.activeTabId;
      const tab = state.tabs.find((t) => t.id === targetTabId);
      if (!tab) return;
      const nextReqId = tab.requestId + 1;
      const isNewPath = tab.path !== path;

      if (isNewPath || targetTabId === state.activeTabId) {
        if (searchTimer !== null) {
          window.clearTimeout(searchTimer);
          searchTimer = null;
        }
        searchSeq += 1;
        void wfClient.cancelRequest(`search:${targetTabId}`);
      }

      set((s) => ({
        loading: targetTabId === s.activeTabId ? true : s.loading,
        lastError: null,
        selectedPaths: targetTabId === s.activeTabId ? [] : s.selectedPaths,
        searchResults: targetTabId === s.activeTabId ? null : s.searchResults,
        searchLoading: targetTabId === s.activeTabId ? false : s.searchLoading,
        renamingPath: null,
        expandedListPaths: targetTabId === s.activeTabId ? {} : s.expandedListPaths,
        tabs: s.tabs.map((t) => {
          if (t.id !== targetTabId) return t;
          const isNew = t.path !== path;
          const history = isNew
            ? [...t.history.slice(0, t.historyIndex + 1), path]
            : t.history;
          return {
            ...t,
            path,
            title: basename(path) || path,
            history,
            historyIndex: history.length - 1,
            requestId: nextReqId,
            activeTagFilter: null,
            searchQuery: isNew || targetTabId === s.activeTabId ? '' : t.searchQuery,
          };
        }),
      }));

      try {
        const listing = await wfClient.readDir(path, {
          includeHidden: state.settings.showHiddenFiles,
          includeSystem: state.settings.showSystemFiles,
          requestId: nextReqId,
          tabId: targetTabId,
        });
        const currentTab = get().tabs.find((t) => t.id === targetTabId);
        // Stale-race guard: ignore superseded responses
        if (!currentTab || currentTab.requestId !== nextReqId) return;
        if (get().activeTabId === targetTabId) {
          set((s) => ({
            entries: listing.entries,
            loading: false,
            columnEntriesByPath: { ...s.columnEntriesByPath, [path]: listing.entries },
          }));
        }
      } catch (err: unknown) {
        const fsErr = err as { code?: string; message?: string; uacRecommended?: boolean };
        if (fsErr?.code === 'cancelled') return;
        set({ loading: false, lastError: fsErr?.message ?? String(err) });
        if (fsErr?.code === 'accessDenied') {
          get().pushToast({
            title: 'Access Denied',
            body: fsErr.message ?? 'Administrator permissions required.',
            level: 'error',
            uacRecommended: fsErr.uacRecommended,
          });
        }
      }
    },

    async openTarget(target) {
      const state = get();
      const targetKey = normalizePathKey(target.dir);
      const existing = state.tabs.find((t) => normalizePathKey(t.path) === targetKey);
      let tabId: string;
      if (existing) {
        tabId = existing.id;
        set({ activeTabId: tabId, renamingPath: null });
      } else {
        const tab = createTabObject(target.dir, state.settings);
        tabId = tab.id;
        set({ tabs: [...state.tabs, tab], activeTabId: tabId, selectedPaths: [], renamingPath: null });
      }
      await get().navigate(target.dir, tabId);
      if (target.selectPath) {
        const want = normalizePathKey(target.selectPath);
        const match = get().entries.find((e) => normalizePathKey(e.path) === want)?.path;
        if (match) {
          set({ selectedPaths: [match], anchorPath: match });
          requestAnimationFrame(() => {
            document.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
          });
        }
      }
    },

    async goBack() {
      const tab = getActiveTab(get());
      if (tab.historyIndex <= 0) return;
      const nextIdx = tab.historyIndex - 1;
      const path = tab.history[nextIdx]!;
      if (searchTimer !== null) {
        window.clearTimeout(searchTimer);
        searchTimer = null;
      }
      searchSeq += 1;
      void wfClient.cancelRequest(`search:${tab.id}`);
      set((s) => ({
        searchResults: null,
        searchLoading: false,
        tabs: s.tabs.map((t) =>
          t.id === tab.id
            ? { ...t, historyIndex: nextIdx, path, title: basename(path), searchQuery: '' }
            : t,
        ),
      }));
      await get().refresh();
    },

    async goForward() {
      const tab = getActiveTab(get());
      if (tab.historyIndex >= tab.history.length - 1) return;
      const nextIdx = tab.historyIndex + 1;
      const path = tab.history[nextIdx]!;
      if (searchTimer !== null) {
        window.clearTimeout(searchTimer);
        searchTimer = null;
      }
      searchSeq += 1;
      void wfClient.cancelRequest(`search:${tab.id}`);
      set((s) => ({
        searchResults: null,
        searchLoading: false,
        tabs: s.tabs.map((t) =>
          t.id === tab.id
            ? { ...t, historyIndex: nextIdx, path, title: basename(path), searchQuery: '' }
            : t,
        ),
      }));
      await get().refresh();
    },

    async goParent() {
      const tab = getActiveTab(get());
      const p = parentPath(tab.path);
      if (p !== tab.path) await get().navigate(p);
    },

    async refresh() {
      const state = get();
      const tab = getActiveTab(state);
      const nextReqId = tab.requestId + 1;
      set((s) => ({
        tabs: s.tabs.map((t) => (t.id === tab.id ? { ...t, requestId: nextReqId } : t)),
      }));
      try {
        const listing = await wfClient.readDir(tab.path, {
          includeHidden: state.settings.showHiddenFiles,
          includeSystem: state.settings.showSystemFiles,
          requestId: nextReqId,
          tabId: tab.id,
        });
        const currentTab = get().tabs.find((t) => t.id === tab.id);
        if (!currentTab || currentTab.requestId !== nextReqId) return;
        set((s) => ({
          entries: listing.entries,
          loading: false,
          columnEntriesByPath: { ...s.columnEntriesByPath, [tab.path]: listing.entries },
        }));
      } catch {
        set({ loading: false });
      }
    },

    setViewMode(mode) {
      set((s) => ({
        tabs: s.tabs.map((t) => (t.id === s.activeTabId ? { ...t, viewMode: mode } : t)),
        settings: { ...s.settings, defaultViewMode: mode },
      }));
      persistSettings(get().settings);
    },

    setSort(field, direction) {
      set((s) => ({
        tabs: s.tabs.map((t) => {
          if (t.id !== s.activeTabId) return t;
          const nextDir =
            direction ?? (t.sortField === field && t.sortDirection === 'asc' ? 'desc' : 'asc');
          return { ...t, sortField: field, sortDirection: nextDir };
        }),
      }));
    },

    setSearchQuery(q) {
      const state = get();
      const tab = getActiveTab(state);
      const tabId = tab.id;
      const root = tab.path;
      const trimmed = q.trim();

      if (searchTimer !== null) {
        window.clearTimeout(searchTimer);
        searchTimer = null;
      }
      const reqId = ++searchSeq;

      set((s) => ({
        searchResults: trimmed ? s.searchResults : null,
        searchLoading: Boolean(trimmed),
        tabs: s.tabs.map((t) => (t.id === s.activeTabId ? { ...t, searchQuery: q } : t)),
      }));

      if (!trimmed) {
        void wfClient.cancelRequest(`search:${tabId}`);
        return;
      }

      searchTimer = window.setTimeout(() => {
        searchTimer = null;
        void wfClient
          .searchDir(root, trimmed, get().settings.showHiddenFiles, tabId, reqId)
          .then((results) => {
            if (reqId !== searchSeq) return;
            const curTab = getActiveTab(get());
            if (curTab.id !== tabId || curTab.path !== root || curTab.searchQuery.trim() !== trimmed) {
              return;
            }
            set({ searchResults: results, searchLoading: false });
          })
          .catch(() => {
            if (reqId === searchSeq) {
              set({ searchLoading: false });
            }
          });
      }, 150);
    },

    setTagFilter(tag) {
      set((s) => ({
        tabs: s.tabs.map((t) =>
          t.id === s.activeTabId ? { ...t, activeTagFilter: tag } : t,
        ),
      }));
    },

    async loadSubfolderChildren(path) {
      const state = get();
      try {
        const listing = await wfClient.readDir(path, {
          includeHidden: state.settings.showHiddenFiles,
          includeSystem: state.settings.showSystemFiles,
          requestId: Date.now(),
          tabId: `col-${path}`,
        });
        set((s) => ({
          columnEntriesByPath: { ...s.columnEntriesByPath, [path]: listing.entries },
        }));
      } catch {
        set((s) => ({
          columnEntriesByPath: { ...s.columnEntriesByPath, [path]: [] },
        }));
      }
    },

    async toggleListExpand(path) {
      const existing = get().expandedListPaths[path];
      if (existing) {
        set((s) => {
          const next = { ...s.expandedListPaths };
          delete next[path];
          return { expandedListPaths: next };
        });
        return;
      }
      const state = get();
      const listing = await wfClient.readDir(path, {
        includeHidden: state.settings.showHiddenFiles,
        includeSystem: state.settings.showSystemFiles,
        requestId: Date.now(),
        tabId: `exp-${path}`,
      });
      set((s) => ({
        expandedListPaths: { ...s.expandedListPaths, [path]: listing.entries },
      }));
    },

    setSelection(paths, anchor) {
      set((s) => ({
        selectedPaths: paths,
        anchorPath: anchor !== undefined ? anchor : paths[0] ?? s.anchorPath,
      }));
    },

    selectAll() {
      set((s) => ({ selectedPaths: s.entries.map((e) => e.path) }));
    },

    startRename(path) {
      set({ renamingPath: path });
    },

    cancelRename() {
      set({ renamingPath: null });
    },

    async commitRename(fromPath, newName) {
      const trimmed = newName.trim();
      set({ renamingPath: null });
      if (!trimmed || trimmed === basename(fromPath)) return;
      const dest = joinPath(parentPath(fromPath), trimmed);
      try {
        await wfClient.rename(fromPath, dest);
        pushUndo({
          id: `ren-${Date.now()}`,
          label: `Rename ${basename(fromPath)} → ${trimmed}`,
          undo: async () => {
            await wfClient.rename(dest, fromPath);
            await get().refresh();
          },
          redo: async () => {
            await wfClient.rename(fromPath, dest);
            await get().refresh();
          },
        });
        await get().refresh();
        set({ selectedPaths: [dest] });
      } catch (err: unknown) {
        const fsErr = err as { message?: string };
        get().pushToast({
          title: 'Rename Failed',
          body: fsErr?.message ?? String(err),
          level: 'error',
        });
      }
    },

    async createNewFolder() {
      const tab = getActiveTab(get());
      const names = new Set(get().entries.map((e) => e.name));
      let candidate = 'New Folder';
      let i = 2;
      while (names.has(candidate)) {
        candidate = `New Folder ${i++}`;
      }
      const target = joinPath(tab.path, candidate);
      try {
        const created = await wfClient.createDir(target);
        pushUndo({
          id: `mkdir-${Date.now()}`,
          label: `Create ${candidate}`,
          undo: async () => {
            await wfClient.trash([created.path]);
            await get().refresh();
          },
          redo: async () => {
            await wfClient.createDir(created.path);
            await get().refresh();
          },
        });
        await get().refresh();
        set({ selectedPaths: [created.path], renamingPath: created.path });
      } catch (err: unknown) {
        get().pushToast({
          title: 'Create Folder Failed',
          body: err instanceof Error ? err.message : String(err),
          level: 'error',
        });
      }
    },

    async createNewFile() {
      const tab = getActiveTab(get());
      const names = new Set(get().entries.map((e) => e.name));
      let candidate = 'Untitled.txt';
      let i = 2;
      while (names.has(candidate)) {
        candidate = `Untitled ${i++}.txt`;
      }
      const target = joinPath(tab.path, candidate);
      try {
        const created = await wfClient.createFile(target);
        await get().refresh();
        set({ selectedPaths: [created.path], renamingPath: created.path });
      } catch (err: unknown) {
        get().pushToast({
          title: 'Create File Failed',
          body: err instanceof Error ? err.message : String(err),
          level: 'error',
        });
      }
    },

    copyToClipboard(mode, paths) {
      const target = paths ?? get().selectedPaths;
      if (target.length === 0) return;
      set({ clipboard: { mode, paths: [...target] } });
      get().pushToast({
        title: mode === 'copy' ? 'Copied to Clipboard' : 'Cut to Clipboard',
        body: `${target.length} item(s) ready to paste.`,
        level: 'info',
      });
    },

    async pasteIntoCurrent() {
      const clip = get().clipboard;
      if (!clip || clip.paths.length === 0) return;
      const destDir = getActiveTab(get()).path;
      await performTransferItem(clip.mode === 'copy' ? 'copy' : 'move', clip.paths, destDir);
      if (clip.mode === 'cut') set({ clipboard: null });
    },

    async trashSelected(paths) {
      const target = paths ?? get().selectedPaths;
      if (target.length === 0) return;
      await wfClient.trash(target);
      pushUndo({
        id: `trash-${Date.now()}`,
        label: `Move ${target.length} item(s) to Trash`,
        undo: async () => {
          await wfClient.restoreTrash(target);
          await get().refresh();
        },
        redo: async () => {
          await wfClient.trash(target);
          await get().refresh();
        },
      });
      set({ selectedPaths: [] });
      await get().refresh();
    },

    async restoreFromTrash(paths) {
      const target = paths ?? get().selectedPaths;
      if (target.length === 0) return;
      try {
        await wfClient.restoreTrash(target);
        set({ selectedPaths: [] });
        get().pushToast({
          title: 'Restored',
          body: `${target.length} item(s) restored.`,
          level: 'info',
        });
        await get().refresh();
      } catch (err: unknown) {
        get().pushToast({
          title: 'Restore Failed',
          body: (err as { message?: string })?.message ?? String(err),
          level: 'error',
        });
      }
    },

    async deletePermanentSelected(paths) {
      const target = paths ?? get().selectedPaths;
      if (target.length === 0) return;
      try {
        await wfClient.deletePermanent(target);
        set({ selectedPaths: [] });
        await get().refresh();
      } catch (err: unknown) {
        get().pushToast({
          title: 'Delete Failed',
          body: (err as { message?: string })?.message ?? String(err),
          level: 'error',
        });
      }
    },

    async emptyTrash() {
      try {
        await wfClient.emptyTrash();
        set({ selectedPaths: [] });
        get().pushToast({ title: 'Trash Emptied', body: 'Recycle Bin is now empty.', level: 'info' });
        await get().refresh();
      } catch (err: unknown) {
        get().pushToast({
          title: 'Empty Trash Failed',
          body: (err as { message?: string })?.message ?? String(err),
          level: 'error',
        });
      }
    },

    async moveEntriesToFolder(sources, destDir) {
      await performTransferItem('move', sources, destDir);
    },

    async commitBatchRename(pairs) {
      const applied: Array<{ from: string; to: string }> = [];
      for (const pair of pairs) {
        if (pair.nextName === pair.entry.name) continue;
        const to = joinPath(pair.entry.parentPath, pair.nextName);
        await wfClient.rename(pair.entry.path, to);
        applied.push({ from: pair.entry.path, to });
      }
      if (applied.length > 0) {
        pushUndo({
          id: `batch-${Date.now()}`,
          label: `Batch rename ${applied.length} item(s)`,
          undo: async () => {
            for (const a of [...applied].reverse()) {
              await wfClient.rename(a.to, a.from);
            }
            await get().refresh();
          },
          redo: async () => {
            for (const a of applied) {
              await wfClient.rename(a.from, a.to);
            }
            await get().refresh();
          },
        });
      }
      set({ batchRenameOpen: false });
      await get().refresh();
    },

    resolveConflict(strategy, applyToAll) {
      const resolver = get().conflictResolver;
      set((s) => ({
        conflicts: s.conflicts.slice(1),
        conflictResolver: null,
      }));
      resolver?.({ strategy, applyToAll });
    },

    cancelTransfer(id) {
      set((s) => ({
        transfers: s.transfers.map((t) =>
          t.id === id ? { ...t, status: 'cancelled' } : t,
        ),
      }));
    },

    async undo() {
      const stack = get().undoStack;
      const last = stack[stack.length - 1];
      if (!last) return;
      set((s) => ({ undoStack: s.undoStack.slice(0, -1), redoStack: [...s.redoStack, last] }));
      await last.undo();
      get().pushToast({ title: 'Undone', body: last.label, level: 'info' });
    },

    async redo() {
      const stack = get().redoStack;
      const last = stack[stack.length - 1];
      if (!last) return;
      set((s) => ({ redoStack: s.redoStack.slice(0, -1), undoStack: [...s.undoStack, last] }));
      await last.redo();
      get().pushToast({ title: 'Redone', body: last.label, level: 'info' });
    },

    async setTagsForPaths(paths, tags) {
      const targetSet = new Set(paths.map((p) => p.toLowerCase()));
      set((s) => ({
        entries: s.entries.map((e) =>
          targetSet.has(e.path.toLowerCase()) ? { ...e, tags: [...tags] } : e,
        ),
      }));
      const meta = await wfClient.setTags(paths, tags);
      set({ metadata: meta });
    },

    switchTheme(themeId) {
      const theme = get().themes.find((t) => t.id === themeId);
      if (!theme) {
        get().pushToast({
          title: 'Theme Not Found',
          body: `Theme "${themeId}" is not installed.`,
          level: 'error',
        });
        return;
      }
      const nextSettings = { ...get().settings, activeThemeId: theme.id };
      set({ activeTheme: theme, settings: nextSettings });
      applyThemeNow(theme, nextSettings, get().focused, get().maximized, true);
      persistSettings(nextSettings);
    },

    setColorMode(mode) {
      const nextSettings = { ...get().settings, colorMode: mode };
      set({ settings: nextSettings });
      applyThemeNow(get().activeTheme, nextSettings, get().focused, get().maximized, true);
      persistSettings(nextSettings);
    },

    setKeymapPreset(preset) {
      const nextSettings = { ...get().settings, keymapPreset: preset };
      set({ settings: nextSettings });
      persistSettings(nextSettings);
      get().pushToast({
        title: 'Keymap Updated',
        body: preset === 'windows' ? 'Windows-native preset active (Enter opens, F2 renames).' : 'macOS Finder preset active (Enter renames, Ctrl/⌘+O opens).',
        level: 'info',
      });
    },

    async toggleHiddenFiles() {
      const nextVal = !get().settings.showHiddenFiles;
      const nextSettings = {
        ...get().settings,
        showHiddenFiles: nextVal,
        showSystemFiles: nextVal,
      };
      set({ settings: nextSettings });
      persistSettings(nextSettings);
      await get().refresh();
    },

    setIconSize(size) {
      const clamped = Math.round(Math.max(ICON_SIZE_MIN, Math.min(ICON_SIZE_MAX, size)));
      if (get().settings.iconSize === clamped) return;
      const nextSettings = { ...get().settings, iconSize: clamped };
      set({ settings: nextSettings });
      if (iconSizePersistTimer !== null) window.clearTimeout(iconSizePersistTimer);
      iconSizePersistTimer = window.setTimeout(() => {
        iconSizePersistTimer = null;
        persistSettings(get().settings);
      }, 250);
    },

    toggleSidebar() {
      const nextSettings = { ...get().settings, sidebarVisible: !get().settings.sidebarVisible };
      set({ settings: nextSettings });
      persistSettings(nextSettings);
    },

    setSidebarWidth(w) {
      const clamped = Math.max(168, Math.min(380, w));
      set((s) => ({ settings: { ...s.settings, sidebarWidth: clamped } }));
    },

    togglePluginEnabled(pluginId) {
      set((s) => {
        const plugins = s.plugins.map((p) =>
          p.manifest.id === pluginId ? { ...p, enabled: !p.enabled } : p,
        );
        const disabledPluginIds = plugins.filter((p) => !p.enabled).map((p) => p.manifest.id);
        const settings = { ...s.settings, disabledPluginIds };
        persistSettings(settings);
        return { plugins, settings };
      });
    },

    openEntry(entry) {
      if (isFolderKind(entry.kind)) {
        void get().navigate(entry.path);
      } else if (entry.extension === 'zip') {
        set({ archiveModal: { mode: 'extract', entry } });
      } else {
        void wfClient.openDefault(entry.path).catch((err: unknown) => {
          get().pushToast({
            title: 'Unable to Open File',
            body: (err as { message?: string })?.message ?? String(err),
            level: 'error',
          });
        });
      }
    },

    openContextMenu(x, y, entries, isBackground) {
      set({ contextMenu: { open: true, x, y, entries, isBackground } });
    },

    closeContextMenu() {
      set((s) => ({ contextMenu: { ...s.contextMenu, open: false } }));
    },

    setQuickLookEntry(entry) {
      set({ quickLookEntry: entry });
    },

    setGetInfoEntry(entry) {
      set({ getInfoEntry: entry });
    },

    setBatchRenameOpen(open) {
      set({ batchRenameOpen: open });
    },

    setArchiveModal(modal) {
      set({ archiveModal: modal });
    },

    setPdfPasswordEntry(entry) {
      set({ pdfPasswordEntry: entry });
    },

    setAboutOpen(open) {
      set({ aboutOpen: open });
    },

    setSettingsOpen(open) {
      set({ settingsOpen: open });
    },

    setFtpPanel(panel) {
      set({ ftpPanel: panel });
    },

    setSshPanel(panel) {
      set({ sshPanel: panel });
    },

    setPathBarEditing(editing) {
      set({ pathBarEditing: editing });
    },

    requestSearchFocus() {
      set((s) => ({ searchFocusNonce: s.searchFocusNonce + 1 }));
    },
  };
});

/** Pure helper — call inside useMemo (NEVER directly as a Zustand selector to avoid infinite loops). */
export function filterVisibleEntries(
  entries: FileEntry[],
  activeTagFilter: ColorTag | null,
  searchQuery: string,
): FileEntry[] {
  const q = searchQuery.trim().toLowerCase();
  if (!activeTagFilter && !q) return entries;
  return entries.filter((e) => {
    if (activeTagFilter && !e.tags.includes(activeTagFilter)) return false;
    if (q && !e.name.toLowerCase().includes(q)) return false;
    return true;
  });
}
