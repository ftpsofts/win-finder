import React from 'react';
import { X } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { MotionModal } from './MotionModal';

export const SettingsModal: React.FC = () => {
  const open = useAppStore((s) => s.settingsOpen);
  const setOpen = useAppStore((s) => s.setSettingsOpen);
  const settings = useAppStore((s) => s.settings);
  const themes = useAppStore((s) => s.themes);
  const activeTheme = useAppStore((s) => s.activeTheme);
  const plugins = useAppStore((s) => s.plugins);
  const brokenDemo = useAppStore((s) => s.brokenPluginDemoActive);

  const switchTheme = useAppStore((s) => s.switchTheme);
  const setColorMode = useAppStore((s) => s.setColorMode);
  const setKeymapPreset = useAppStore((s) => s.setKeymapPreset);
  const toggleHiddenFiles = useAppStore((s) => s.toggleHiddenFiles);
  const setIconSize = useAppStore((s) => s.setIconSize);
  const togglePluginEnabled = useAppStore((s) => s.togglePluginEnabled);
  const setBrokenPluginDemo = useAppStore((s) => s.setBrokenPluginDemo);
  const loadSyntheticStressItems = useAppStore((s) => s.loadSyntheticStressItems);

  return (
    <MotionModal
      open={open}
      onClose={() => setOpen(false)}
      ariaLabel="Settings"
      testId="settings-modal"
      className="wf-glass-panel w-full max-w-lg p-5 flex flex-col gap-4 max-h-[82vh] overflow-y-auto"
    >
        <div className="flex items-center justify-between">
          <div className="text-sm font-semibold">Settings, Themes &amp; Plugins</div>
          <button type="button" onClick={() => setOpen(false)} className="border-none bg-transparent cursor-pointer" style={{ color: 'var(--wf-icon-secondary)' }}>
            <X size={16} />
          </button>
        </div>

        {/* Theme Switcher */}
        <section className="flex flex-col gap-2">
          <div className="text-xs font-semibold">Active Theme (Live Hot-Swap)</div>
          <div className="grid grid-cols-1 gap-2">
            {themes.map((t) => {
              const active = t.id === activeTheme.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`theme-option-${t.id}`}
                  onClick={() => switchTheme(t.id)}
                  className="text-left p-3 cursor-pointer flex items-center justify-between"
                  style={{
                    background: active ? 'var(--wf-accent-soft)' : 'var(--wf-bg-surface)',
                    border: active ? '1px solid var(--wf-accent)' : '1px solid var(--wf-border-subtle)',
                    borderRadius: 'var(--wf-radius-control)',
                    color: 'var(--wf-text-primary)',
                  }}
                >
                  <div>
                    <div className="text-xs font-semibold">{t.name}</div>
                    <div className="text-[11px]" style={{ color: 'var(--wf-text-secondary)' }}>
                      Controls: {t.layout.controlsPosition} · Toolbar: {t.layout.toolbarStyle} · Blur: {t.layout.backdropBlur}
                    </div>
                  </div>
                  <span className="text-[10px] font-mono">{t.id}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Appearance Mode */}
        <section className="flex items-center justify-between text-xs">
          <span>Color Mode</span>
          <div className="flex gap-1">
            {(['system', 'light', 'dark'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setColorMode(m)}
                className="px-2.5 py-1 capitalize border-none cursor-pointer"
                style={{
                  background: settings.colorMode === m ? 'var(--wf-accent)' : 'var(--wf-bg-hover)',
                  color: settings.colorMode === m ? 'var(--wf-text-on-accent)' : 'var(--wf-text-primary)',
                  borderRadius: 'var(--wf-radius-control)',
                }}
              >
                {m}
              </button>
            ))}
          </div>
        </section>

        {/* Keymap Preset */}
        <section className="flex items-center justify-between text-xs">
          <div>
            <div className="font-medium">Keymap Preset</div>
            <div className="text-[11px]" style={{ color: 'var(--wf-text-muted)' }}>
              {settings.keymapPreset === 'windows' ? 'Enter opens · F2 renames' : 'Enter renames · Ctrl/⌘+O opens'}
            </div>
          </div>
          <div className="flex gap-1">
            {(['windows', 'macos'] as const).map((p) => (
              <button
                key={p}
                type="button"
                data-testid={`keymap-${p}`}
                onClick={() => setKeymapPreset(p)}
                className="px-2.5 py-1 border-none cursor-pointer"
                style={{
                  background: settings.keymapPreset === p ? 'var(--wf-accent)' : 'var(--wf-bg-hover)',
                  color: settings.keymapPreset === p ? 'var(--wf-text-on-accent)' : 'var(--wf-text-primary)',
                  borderRadius: 'var(--wf-radius-control)',
                }}
              >
                {p === 'windows' ? 'Windows' : 'macOS'}
              </button>
            ))}
          </div>
        </section>

        {/* Hidden Files & Icon Size */}
        <section className="flex items-center justify-between text-xs">
          <span>Show Hidden &amp; System Files</span>
          <input type="checkbox" checked={settings.showHiddenFiles} onChange={() => void toggleHiddenFiles()} />
        </section>

        <section className="flex items-center justify-between gap-4 text-xs">
          <span>Icon Size ({settings.iconSize}px)</span>
          <input type="range" min={56} max={148} value={settings.iconSize} onChange={(e) => setIconSize(Number(e.target.value))} />
        </section>

        {/* Plugins */}
        <section className="flex flex-col gap-2">
          <div className="text-xs font-semibold">Installed Plugins</div>
          {plugins.length === 0 ? (
            <div
              className="p-2.5 text-xs"
              style={{
                background: 'var(--wf-bg-surface)',
                border: '1px solid var(--wf-border-subtle)',
                borderRadius: 'var(--wf-radius-control)',
                color: 'var(--wf-text-muted)',
              }}
            >
              No optional UI plugins installed. Core shell integration runs via win32-shell-bridge.
            </div>
          ) : (
            plugins.map((p) => (
              <div
                key={p.manifest.id}
                className="flex items-center justify-between p-2.5 text-xs"
                style={{
                  background: 'var(--wf-bg-surface)',
                  border: '1px solid var(--wf-border-subtle)',
                  borderRadius: 'var(--wf-radius-control)',
                }}
              >
                <div>
                  <div className="font-medium">{p.manifest.name}</div>
                  <div className="text-[11px]" style={{ color: 'var(--wf-text-secondary)' }}>
                    {p.manifest.id} v{p.manifest.version}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={p.enabled}
                  onChange={() => togglePluginEnabled(p.manifest.id)}
                />
              </div>
            ))
          )}
        </section>

        {/* Verification Tools */}
        <section className="flex items-center justify-between gap-2 pt-2 text-xs" style={{ borderTop: '1px solid var(--wf-border-subtle)' }}>
          <button
            type="button"
            onClick={() => {
              loadSyntheticStressItems(50_000);
              setOpen(false);
            }}
            className="px-2.5 py-1.5 border-none cursor-pointer"
            style={{
              background: 'var(--wf-bg-hover)',
              color: 'var(--wf-text-primary)',
              borderRadius: 'var(--wf-radius-control)',
            }}
          >
            Load 50,000 Test Items
          </button>
          <button
            type="button"
            data-testid="toggle-broken-plugin-demo"
            onClick={() => setBrokenPluginDemo(!brokenDemo)}
            className="px-2.5 py-1.5 border-none cursor-pointer"
            style={{
              background: brokenDemo ? 'var(--wf-danger)' : 'var(--wf-bg-hover)',
              color: brokenDemo ? '#FFFFFF' : 'var(--wf-text-primary)',
              borderRadius: 'var(--wf-radius-control)',
            }}
          >
            {brokenDemo ? 'Disable Broken Plugin Demo' : 'Simulate Broken Plugin'}
          </button>
        </section>
    </MotionModal>
  );
};
