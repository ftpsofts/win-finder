import React, { useMemo } from 'react';
import { useAppStore, filterVisibleEntries } from '../stores/useAppStore';
import { formatBytes } from '../utils/format';

export const StatusBar: React.FC = () => {
  const visible = useAppStore((s) => s.settings.statusBarVisible);
  const keymapPreset = useAppStore((s) => s.settings.keymapPreset);
  const allEntries = useAppStore((s) => s.entries);
  const searchResults = useAppStore((s) => s.searchResults);
  const searchLoading = useAppStore((s) => s.searchLoading);
  const activeTab = useAppStore((s) => s.tabs.find((t) => t.id === s.activeTabId) ?? s.tabs[0]!);
  const selectedPaths = useAppStore((s) => s.selectedPaths);
  const volumes = useAppStore((s) => s.volumes);
  const sidecarStatus = useAppStore((s) => s.sidecarStatus);
  const setKeymapPreset = useAppStore((s) => s.setKeymapPreset);

  const isSearching = activeTab.searchQuery.trim().length > 0;
  const entries = useMemo(
    () =>
      isSearching && searchResults !== null
        ? filterVisibleEntries(searchResults, activeTab.activeTagFilter, '')
        : filterVisibleEntries(allEntries, activeTab.activeTagFilter, activeTab.searchQuery),
    [allEntries, searchResults, isSearching, activeTab.activeTagFilter, activeTab.searchQuery],
  );

  if (!visible) return null;

  const selectedBytes = entries
    .filter((e) => selectedPaths.includes(e.path))
    .reduce((acc, e) => acc + e.sizeBytes, 0);
  const primaryVol = volumes[0];

  return (
    <footer
      data-testid="status-bar"
      className="wf-statusbar flex items-center justify-between px-3.5 text-[12px] font-medium shrink-0 tabular-nums"
      style={{ color: 'var(--wf-text-secondary)' }}
    >
      <div className="flex items-center gap-3">
        <span>
          {entries.length.toLocaleString()} item{entries.length === 1 ? '' : 's'}
          {isSearching && (searchLoading ? ' (searching…)' : ' found')}
        </span>
        {activeTab.activeTagFilter && (
          <span className="capitalize font-medium" style={{ color: 'var(--wf-accent)' }}>
            Tag: {activeTab.activeTagFilter}
          </span>
        )}
        {selectedPaths.length > 0 && (
          <span>
            {selectedPaths.length} selected ({formatBytes(selectedBytes)})
          </span>
        )}
        {primaryVol && primaryVol.freeBytes > 0 && (
          <span>{formatBytes(primaryVol.freeBytes)} available</span>
        )}
      </div>

      <div className="flex items-center gap-3">
        {sidecarStatus && (
          <span className="flex items-center gap-1" title={`Shell bridge: ${sidecarStatus.state}`}>
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{
                background:
                  sidecarStatus.state === 'ready'
                    ? 'var(--wf-success)'
                    : sidecarStatus.state === 'circuit-open'
                      ? 'var(--wf-danger)'
                      : 'var(--wf-warning)',
              }}
            />
            {sidecarStatus.pluginId}
          </span>
        )}
        <button
          type="button"
          onClick={() => setKeymapPreset(keymapPreset === 'windows' ? 'macos' : 'windows')}
          className="wf-hover-btn px-2.5 py-0.5 border-none cursor-pointer text-[11.5px] font-medium"
          style={{
            background: 'var(--wf-bg-hover)',
            color: 'var(--wf-text-primary)',
            borderRadius: 'var(--wf-radius-pill)',
          }}
          title="Click to toggle Windows / macOS keymap preset"
        >
          Keymap: {keymapPreset === 'windows' ? 'Windows' : 'macOS'}
        </button>
      </div>
    </footer>
  );
};
