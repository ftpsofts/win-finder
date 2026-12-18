import React from 'react';
import { useAppStore, selectVisibleEntries } from '../stores/useAppStore';
import { formatBytes } from '../utils/format';

export const StatusBar: React.FC = () => {
  const visible = useAppStore((s) => s.settings.statusBarVisible);
  const keymapPreset = useAppStore((s) => s.settings.keymapPreset);
  const entries = useAppStore(selectVisibleEntries);
  const selectedPaths = useAppStore((s) => s.selectedPaths);
  const volumes = useAppStore((s) => s.volumes);
  const sidecarStatus = useAppStore((s) => s.sidecarStatus);
  const setKeymapPreset = useAppStore((s) => s.setKeymapPreset);

  if (!visible) return null;

  const selectedBytes = entries
    .filter((e) => selectedPaths.includes(e.path))
    .reduce((acc, e) => acc + e.sizeBytes, 0);
  const primaryVol = volumes[0];

  return (
    <footer
      data-testid="status-bar"
      className="wf-statusbar flex items-center justify-between px-3 text-[11px] shrink-0"
      style={{ color: 'var(--wf-text-secondary)' }}
    >
      <div className="flex items-center gap-3">
        <span>{entries.length.toLocaleString()} item{entries.length === 1 ? '' : 's'}</span>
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
          className="px-1.5 py-0.5 border-none cursor-pointer text-[10px] font-medium"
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
