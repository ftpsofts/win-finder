import React, { useEffect, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FolderOpen, Trash2 } from 'lucide-react';
import { useAppStore, filterVisibleEntries } from './stores/useAppStore';
import { computeWheelIconSize, isPathInTrash, sortEntries } from './utils/format';
import { matchKeyAction } from './utils/keymap';
import { TitleToolbar } from './components/TitleToolbar';
import { TabBar } from './components/TabBar';
import { Sidebar } from './components/Sidebar';
import { PathBar } from './components/PathBar';
import { StatusBar } from './components/StatusBar';
import { IconView } from './components/views/IconView';
import { ListView } from './components/views/ListView';
import { ColumnView } from './components/views/ColumnView';
import { GalleryView } from './components/views/GalleryView';
import { QuickLookModal } from './components/QuickLookModal';
import { ContextMenu } from './components/ContextMenu';
import { TransferQueue } from './components/TransferQueue';
import { ConflictModal } from './components/ConflictModal';
import { BatchRenameModal } from './components/BatchRenameModal';
import { ArchiveModal } from './components/ArchiveModal';
import { PdfPasswordModal } from './components/PdfPasswordModal';
import { GetInfoModal } from './components/GetInfoModal';
import { AboutModal } from './components/AboutModal';
import { SettingsModal } from './components/SettingsModal';
import { FtpPanelModal } from './components/FtpPanelModal';
import { SshPanelModal } from './components/SshPanelModal';
import { ErrorToastStack } from './components/ErrorToast';
import { MacButton } from './components/MacControls';

export const App: React.FC = () => {
  const init = useAppStore((s) => s.init);
  const initialized = useAppStore((s) => s.initialized);
  const activeTab = useAppStore((s) => s.tabs.find((t) => t.id === s.activeTabId) ?? s.tabs[0]!);
  const entries = useAppStore((s) => s.entries);
  const searchResults = useAppStore((s) => s.searchResults);
  const searchLoading = useAppStore((s) => s.searchLoading);
  const virtualFolders = useAppStore((s) => s.virtualFolders);
  const emptyTrash = useAppStore((s) => s.emptyTrash);
  const loading = useAppStore((s) => s.loading);
  const lastError = useAppStore((s) => s.lastError);
  const animFast = useAppStore((s) => s.activeTheme.animations.durationFastMs);
  const inTrash = useMemo(
    () => isPathInTrash(activeTab.path, virtualFolders),
    [activeTab.path, virtualFolders],
  );
  const isSearching = activeTab.searchQuery.trim().length > 0;

  const visibleEntries = useMemo(
    () =>
      isSearching && searchResults !== null
        ? filterVisibleEntries(searchResults, activeTab.activeTagFilter, '')
        : filterVisibleEntries(entries, activeTab.activeTagFilter, activeTab.searchQuery),
    [entries, searchResults, isSearching, activeTab.activeTagFilter, activeTab.searchQuery],
  );

  const sortedEntries = useMemo(
    () => sortEntries(visibleEntries, activeTab.sortField, activeTab.sortDirection),
    [visibleEntries, activeTab.sortField, activeTab.sortDirection],
  );

  useEffect(() => {
    void init();
  }, [init]);

  const wheelIconSizeRef = useRef<number | null>(null);
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      // Always block WebView/browser page zoom on Ctrl/Cmd+scroll.
      e.preventDefault();
      const state = useAppStore.getState();
      const tab = state.tabs.find((t) => t.id === state.activeTabId) ?? state.tabs[0];
      if (!tab || tab.viewMode !== 'icon') return;
      const storeSize = state.settings.iconSize;
      const base =
        wheelIconSizeRef.current !== null && Math.round(wheelIconSizeRef.current) === storeSize
          ? wheelIconSizeRef.current
          : storeSize;
      const nextFloat = computeWheelIconSize(base, e.deltaY, e.deltaMode);
      wheelIconSizeRef.current = nextFloat;
      const nextRounded = Math.round(nextFloat);
      if (nextRounded !== storeSize) state.setIconSize(nextRounded);
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => window.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const state = useAppStore.getState();
      const action = matchKeyAction(e, state.settings.keymapPreset);
      if (!action) return;

      if (action === 'escape') {
        if (state.quickLookEntry) {
          state.setQuickLookEntry(null);
          return;
        }
        if (state.getInfoEntry) {
          state.setGetInfoEntry(null);
          return;
        }
        if (state.contextMenu.open) {
          state.closeContextMenu();
          return;
        }
        if (state.batchRenameOpen) {
          state.setBatchRenameOpen(false);
          return;
        }
        if (state.archiveModal) {
          state.setArchiveModal(null);
          return;
        }
        if (state.pdfPasswordEntry) {
          state.setPdfPasswordEntry(null);
          return;
        }
        if (state.settingsOpen) {
          state.setSettingsOpen(false);
          return;
        }
        if (state.ftpPanel.open) {
          state.setFtpPanel({ open: false });
          return;
        }
        if (state.sshPanel.open) {
          state.setSshPanel({ open: false });
          return;
        }
        if (state.aboutOpen) {
          state.setAboutOpen(false);
          return;
        }
        if (state.renamingPath) {
          state.cancelRename();
          return;
        }
        state.setSelection([]);
        return;
      }

      const firstSelected = state.entries.find((item) => state.selectedPaths.includes(item.path));

      switch (action) {
        case 'open':
          if (firstSelected) {
            e.preventDefault();
            state.openEntry(firstSelected);
          }
          break;
        case 'refresh':
          e.preventDefault();
          void state.refresh();
          break;
        case 'rename':
          if (firstSelected) {
            e.preventDefault();
            state.startRename(firstSelected.path);
          }
          break;
        case 'parent':
          e.preventDefault();
          void state.goParent();
          break;
        case 'back':
          e.preventDefault();
          void state.goBack();
          break;
        case 'forward':
          e.preventDefault();
          void state.goForward();
          break;
        case 'newTab':
          e.preventDefault();
          state.createTab();
          break;
        case 'closeTab':
          e.preventDefault();
          state.closeTab(state.activeTabId);
          break;
        case 'nextTab':
          e.preventDefault();
          state.cycleTab(1);
          break;
        case 'prevTab':
          e.preventDefault();
          state.cycleTab(-1);
          break;
        case 'newFolder':
          e.preventDefault();
          void state.createNewFolder();
          break;
        case 'quickLook':
          if (state.quickLookEntry) {
            e.preventDefault();
            state.setQuickLookEntry(null);
          } else if (firstSelected) {
            e.preventDefault();
            state.setQuickLookEntry(firstSelected);
          }
          break;
        case 'getInfo':
          if (firstSelected) {
            e.preventDefault();
            state.setGetInfoEntry(firstSelected);
          }
          break;
        case 'toggleHidden':
          e.preventDefault();
          void state.toggleHiddenFiles();
          break;
        case 'viewIcon':
          e.preventDefault();
          state.setViewMode('icon');
          break;
        case 'viewList':
          e.preventDefault();
          state.setViewMode('list');
          break;
        case 'viewColumn':
          e.preventDefault();
          state.setViewMode('column');
          break;
        case 'viewGallery':
          e.preventDefault();
          state.setViewMode('gallery');
          break;
        case 'focusPathBar':
          e.preventDefault();
          state.setPathBarEditing(true);
          break;
        case 'focusSearch':
          e.preventDefault();
          state.requestSearchFocus();
          break;
        case 'selectAll':
          e.preventDefault();
          state.selectAll();
          break;
        case 'copy':
          if (state.selectedPaths.length > 0) {
            e.preventDefault();
            state.copyToClipboard('copy');
          }
          break;
        case 'cut':
          if (state.selectedPaths.length > 0) {
            e.preventDefault();
            state.copyToClipboard('cut');
          }
          break;
        case 'paste':
          if (state.clipboard) {
            e.preventDefault();
            void state.pasteIntoCurrent();
          }
          break;
        case 'trash':
          if (state.selectedPaths.length > 0) {
            e.preventDefault();
            const active = state.tabs.find((t) => t.id === state.activeTabId) ?? state.tabs[0];
            if (active && isPathInTrash(active.path, state.virtualFolders)) {
              void state.deletePermanentSelected();
            } else {
              void state.trashSelected();
            }
          }
          break;
        case 'deletePermanent':
          if (state.selectedPaths.length > 0) {
            e.preventDefault();
            void state.deletePermanentSelected();
          }
          break;
        case 'undo':
          e.preventDefault();
          void state.undo();
          break;
        case 'redo':
          e.preventDefault();
          void state.redo();
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!initialized) {
    return (
      <div className="wf-window-shell items-center justify-center text-xs" style={{ color: 'var(--wf-text-muted)' }}>
        Loading WinFinder…
      </div>
    );
  }

  return (
    <div className="wf-window-shell" data-testid="winfinder-shell">
      <TitleToolbar />
      <TabBar />

      <div className="flex flex-1 min-h-0 overflow-hidden">
        <Sidebar />
        <main className="wf-content flex flex-col flex-1 min-w-0 min-h-0 relative">
          {inTrash && (
            <div
              data-testid="trash-banner"
              className="flex items-center justify-between gap-3 px-4 py-2 shrink-0 text-[12.5px]"
              style={{
                background: 'var(--wf-bg-surface)',
                borderBottom: '1px solid var(--wf-border-subtle)',
                color: 'var(--wf-text-secondary)',
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Trash2 size={14} style={{ color: 'var(--wf-icon-secondary)' }} />
                <span className="font-medium truncate" style={{ color: 'var(--wf-text-primary)' }}>
                  Trash
                </span>
                <span className="tabular-nums">
                  {entries.length === 0
                    ? 'Empty'
                    : `${entries.length} ${entries.length === 1 ? 'item' : 'items'}`}
                </span>
              </div>
              <MacButton
                variant="danger"
                data-testid="empty-trash-btn"
                disabled={entries.length === 0}
                onClick={() => void emptyTrash()}
                className="py-1 px-3 text-[12px]"
              >
                Empty Trash
              </MacButton>
            </div>
          )}
          <AnimatePresence mode="wait" initial={false}>
            {loading ? (
              <motion.div
                key="state-loading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: Math.min(0.14, animFast / 1000) }}
                className="flex-1 flex items-center justify-center text-xs"
                style={{ color: 'var(--wf-text-muted)' }}
              >
                Loading…
              </motion.div>
            ) : lastError ? (
              <motion.div
                key="state-error"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: Math.min(0.16, animFast / 1000) }}
                className="flex-1 flex flex-col items-center justify-center gap-2 text-xs p-6 text-center"
              >
                <div className="font-semibold" style={{ color: 'var(--wf-danger)' }}>
                  Unable to open folder
                </div>
                <div style={{ color: 'var(--wf-text-secondary)' }}>{lastError}</div>
              </motion.div>
            ) : sortedEntries.length === 0 ? (
              <motion.div
                key={`state-empty-${activeTab.activeTagFilter ?? 'all'}`}
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: Math.min(0.16, animFast / 1000) }}
                className="flex-1 flex flex-col items-center justify-center gap-2 text-xs"
                style={{ color: 'var(--wf-text-muted)' }}
              >
                <FolderOpen size={36} strokeWidth={1.3} />
                <span>
                  {isSearching
                    ? searchLoading
                      ? `Searching for "${activeTab.searchQuery.trim()}"…`
                      : `No items match "${activeTab.searchQuery.trim()}"`
                    : activeTab.activeTagFilter
                      ? `No items tagged "${activeTab.activeTagFilter}" in this folder`
                      : 'This folder is empty'}
                </span>
              </motion.div>
            ) : (
              <motion.div
                key={`${activeTab.viewMode}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -3 }}
                transition={{ duration: Math.min(0.14, animFast / 1000) }}
                className="flex flex-col flex-1 min-h-0 min-w-0"
              >
                {activeTab.viewMode === 'icon' ? (
                  <IconView entries={sortedEntries} />
                ) : activeTab.viewMode === 'list' ? (
                  <ListView entries={sortedEntries} />
                ) : activeTab.viewMode === 'column' ? (
                  <ColumnView entries={sortedEntries} />
                ) : (
                  <GalleryView entries={sortedEntries} />
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </div>

      <PathBar />
      <StatusBar />

      {/* Overlays & Modals */}
      <QuickLookModal />
      <ContextMenu />
      <TransferQueue />
      <ConflictModal />
      <BatchRenameModal />
      <ArchiveModal />
      <PdfPasswordModal />
      <GetInfoModal />
      <AboutModal />
      <SettingsModal />
      <FtpPanelModal />
      <SshPanelModal />
      <ErrorToastStack />
    </div>
  );
};
