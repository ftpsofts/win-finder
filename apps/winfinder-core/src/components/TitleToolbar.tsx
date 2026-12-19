import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Columns3,
  Eye,
  EyeOff,
  FolderPlus,
  GalleryHorizontalEnd,
  Info,
  LayoutGrid,
  List,
  PanelLeft,
  Search,
  Settings,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { isTauriRuntime, wfClient } from '../ipc/client';
import { WindowControls } from './WindowControls';
import type { SortField, ViewMode } from '@winfinder/shared-types';

const isDragTarget = (target: EventTarget | null): boolean =>
  target instanceof Element && !target.closest('button, input, select, option, textarea, a, [data-no-drag]');

const VIEW_ITEMS: Array<{ mode: ViewMode; label: string; icon: React.ReactNode }> = [
  { mode: 'icon', label: 'Icon View', icon: <LayoutGrid size={14} /> },
  { mode: 'list', label: 'List View', icon: <List size={14} /> },
  { mode: 'column', label: 'Column View', icon: <Columns3 size={14} /> },
  { mode: 'gallery', label: 'Gallery View', icon: <GalleryHorizontalEnd size={14} /> },
];

export const TitleToolbar: React.FC = () => {
  const activeTheme = useAppStore((s) => s.activeTheme);
  const tab = useAppStore((s) => s.tabs.find((t) => t.id === s.activeTabId) ?? s.tabs[0]!);
  const settings = useAppStore((s) => s.settings);
  const selectedPaths = useAppStore((s) => s.selectedPaths);
  const entries = useAppStore((s) => s.entries);
  const searchFocusNonce = useAppStore((s) => s.searchFocusNonce);

  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const goBack = useAppStore((s) => s.goBack);
  const goForward = useAppStore((s) => s.goForward);
  const setViewMode = useAppStore((s) => s.setViewMode);
  const setSort = useAppStore((s) => s.setSort);
  const setSearchQuery = useAppStore((s) => s.setSearchQuery);
  const toggleHiddenFiles = useAppStore((s) => s.toggleHiddenFiles);
  const createNewFolder = useAppStore((s) => s.createNewFolder);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const setAboutOpen = useAppStore((s) => s.setAboutOpen);
  const setMaximized = useAppStore((s) => s.setMaximized);

  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (searchFocusNonce > 0) searchRef.current?.focus();
  }, [searchFocusNonce]);

  const handleHeaderMouseDown = (e: React.MouseEvent<HTMLElement>) => {
    if (e.button !== 0 || e.detail !== 1 || !isTauriRuntime() || !isDragTarget(e.target)) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let started = false;

    const cleanup = () => {
      window.removeEventListener('mousemove', onMove, true);
      window.removeEventListener('mouseup', cleanup, true);
      window.removeEventListener('blur', cleanup);
    };

    const onMove = (ev: MouseEvent) => {
      if (started) return;
      if ((ev.buttons & 1) === 0) {
        cleanup();
        return;
      }
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 4) return;
      started = true;
      cleanup();
      void wfClient.startWindowDrag();
    };

    window.addEventListener('mousemove', onMove, true);
    window.addEventListener('mouseup', cleanup, true);
    window.addEventListener('blur', cleanup);
  };

  const handleHeaderDoubleClick = (e: React.MouseEvent<HTMLElement>) => {
    if (e.button !== 0 || !isTauriRuntime() || !isDragTarget(e.target)) return;
    void wfClient.window.toggleMaximize().then(setMaximized);
  };

  const controlsLeft = activeTheme.layout.controlsPosition === 'left';
  const canBack = tab.historyIndex > 0;
  const canForward = tab.historyIndex < tab.history.length - 1;

  const iconBtnStyle: React.CSSProperties = {
    color: 'var(--wf-icon-primary)',
    borderRadius: 'var(--wf-radius-control)',
    padding: '5px',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: 'none',
    background: 'transparent',
    cursor: 'pointer',
  };

  return (
    <header
      data-testid="toolbar"
      onMouseDown={handleHeaderMouseDown}
      onDoubleClick={handleHeaderDoubleClick}
      className="wf-toolbar flex items-center gap-2 px-3 shrink-0"
    >
      {controlsLeft && <WindowControls />}

      <div className="flex items-center gap-1 shrink-0" data-no-drag>
        <button
          type="button"
          title="Toggle Sidebar"
          aria-label="Toggle Sidebar"
          className="wf-focusable wf-hover-btn"
          style={iconBtnStyle}
          onClick={toggleSidebar}
        >
          <PanelLeft size={16} />
        </button>

        <button
          type="button"
          title="Back"
          aria-label="Back"
          disabled={!canBack}
          className="wf-focusable wf-hover-btn disabled:opacity-30"
          style={iconBtnStyle}
          onClick={() => void goBack()}
        >
          <ChevronLeft size={16} />
        </button>

        <button
          type="button"
          title="Forward"
          aria-label="Forward"
          disabled={!canForward}
          className="wf-focusable wf-hover-btn disabled:opacity-30"
          style={iconBtnStyle}
          onClick={() => void goForward()}
        >
          <ChevronRight size={16} />
        </button>
      </div>

      <div
        className="wf-font-display text-[16px] font-semibold truncate min-w-0 flex-1 px-1.5"
        style={{ color: 'var(--wf-text-primary)' }}
      >
        {tab.title}
      </div>

      {/* View Switcher with sliding active pill */}
      <div
        data-no-drag
        className="flex items-center p-0.5 shrink-0 relative"
        style={{
          background: 'var(--wf-bg-hover)',
          borderRadius: 'var(--wf-radius-control)',
          border: '1px solid var(--wf-border-subtle)',
        }}
      >
        {VIEW_ITEMS.map((item) => {
          const active = tab.viewMode === item.mode;
          return (
            <motion.button
              key={item.mode}
              type="button"
              whileTap={{ scale: 0.92 }}
              title={item.label}
              aria-label={item.label}
              data-testid={`view-${item.mode}`}
              aria-pressed={active}
              onClick={() => setViewMode(item.mode)}
              className="wf-focusable wf-hover-btn px-2.5 py-1 relative z-10"
              style={{
                borderRadius: 'calc(var(--wf-radius-control) - 2px)',
                background: 'transparent',
                color: active ? 'var(--wf-text-primary)' : 'var(--wf-icon-secondary)',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              {active && (
                <motion.span
                  layoutId="wf-view-pill"
                  transition={{ type: 'spring', stiffness: 520, damping: 36 }}
                  className="absolute inset-0 -z-10"
                  style={{
                    background: 'var(--wf-bg-tab-active)',
                    borderRadius: 'calc(var(--wf-radius-control) - 2px)',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.12)',
                  }}
                />
              )}
              {item.icon}
            </motion.button>
          );
        })}
      </div>

      {/* Sort Selector */}
      <div data-no-drag className="flex items-center gap-1 shrink-0">
        <SlidersHorizontal size={13} style={{ color: 'var(--wf-icon-secondary)' }} />
        <select
          aria-label="Sort by"
          value={tab.sortField}
          onChange={(e) => setSort(e.target.value as SortField)}
          className="text-[13px] font-medium px-2 py-1 wf-focusable"
          style={{
            background: 'var(--wf-bg-hover)',
            color: 'var(--wf-text-primary)',
            border: '1px solid var(--wf-border-subtle)',
            borderRadius: 'var(--wf-radius-control)',
          }}
        >
          <option value="name">Name</option>
          <option value="modified">Date</option>
          <option value="size">Size</option>
          <option value="kind">Kind</option>
        </select>
      </div>

      {/* Action Buttons */}
      <div data-no-drag className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          title="New Folder (Ctrl+Shift+N)"
          aria-label="New Folder"
          data-testid="new-folder-btn"
          className="wf-focusable wf-hover-btn"
          style={iconBtnStyle}
          onClick={() => void createNewFolder()}
        >
          <FolderPlus size={15} />
        </button>

        <button
          type="button"
          title={settings.showHiddenFiles ? 'Hide Hidden & System Files (Ctrl+Shift+.)' : 'Show Hidden & System Files (Ctrl+Shift+.)'}
          aria-label="Toggle Hidden Files"
          data-testid="toggle-hidden-btn"
          aria-pressed={settings.showHiddenFiles}
          className="wf-focusable wf-hover-btn"
          style={{
            ...iconBtnStyle,
            background: settings.showHiddenFiles ? 'var(--wf-bg-tab-active)' : 'transparent',
            color: settings.showHiddenFiles ? 'var(--wf-text-primary)' : 'var(--wf-icon-primary)',
            boxShadow: settings.showHiddenFiles ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
          }}
          onClick={() => void toggleHiddenFiles()}
        >
          {settings.showHiddenFiles ? <Eye size={15} /> : <EyeOff size={15} />}
        </button>

        <button
          type="button"
          title="Settings & Themes"
          aria-label="Settings"
          data-testid="settings-btn"
          className="wf-focusable wf-hover-btn"
          style={iconBtnStyle}
          onClick={() => setSettingsOpen(true)}
        >
          <Settings size={15} />
        </button>

        <button
          type="button"
          title="About WinFinder"
          aria-label="About WinFinder"
          data-testid="about-btn"
          className="wf-focusable wf-hover-btn"
          style={iconBtnStyle}
          onClick={() => setAboutOpen(true)}
        >
          <Info size={15} />
        </button>
      </div>

      {/* Search */}
      <div
        data-no-drag
        onMouseDown={(e) => e.stopPropagation()}
        onClick={() => searchRef.current?.focus()}
        className="flex items-center gap-1.5 px-2 py-1 shrink-0 w-44 cursor-text"
        style={{
          background: 'var(--wf-bg-hover)',
          border: '1px solid var(--wf-border-subtle)',
          borderRadius: 'var(--wf-radius-control)',
        }}
      >
        <Search size={13} className="shrink-0" style={{ color: 'var(--wf-icon-secondary)' }} />
        <input
          ref={searchRef}
          type="text"
          value={tab.searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onMouseDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setSearchQuery('');
              searchRef.current?.blur();
              return;
            }
            if (!e.ctrlKey && !e.metaKey && !e.altKey) {
              e.stopPropagation();
            }
          }}
          placeholder="Search"
          aria-label="Search folder"
          data-testid="search-input"
          className="bg-transparent border-none outline-none text-[13px] w-full min-w-0"
          style={{
            color: 'var(--wf-text-primary)',
            userSelect: 'text',
            WebkitUserSelect: 'text',
          }}
        />
        {tab.searchQuery && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={(e) => {
              e.stopPropagation();
              setSearchQuery('');
              searchRef.current?.focus();
            }}
            className="shrink-0 p-0 border-none bg-transparent cursor-pointer inline-flex items-center justify-center opacity-70 hover:opacity-100"
            style={{ color: 'var(--wf-icon-secondary)' }}
          >
            <X size={12} />
          </button>
        )}
      </div>

      {!controlsLeft && <WindowControls />}

      {/* Hidden accessibility hint count */}
      <span className="sr-only">
        {selectedPaths.length} of {entries.length} selected
      </span>
    </header>
  );
};
