import React from 'react';
import { motion } from 'framer-motion';
import { Check, X } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { MotionModal } from './MotionModal';
import { MacSegmentedControl, MacSwitch } from './MacControls';

export const SettingsModal: React.FC = () => {
  const open = useAppStore((s) => s.settingsOpen);
  const setOpen = useAppStore((s) => s.setSettingsOpen);
  const settings = useAppStore((s) => s.settings);
  const themes = useAppStore((s) => s.themes);
  const activeTheme = useAppStore((s) => s.activeTheme);
  const plugins = useAppStore((s) => s.plugins);

  const switchTheme = useAppStore((s) => s.switchTheme);
  const setColorMode = useAppStore((s) => s.setColorMode);
  const setKeymapPreset = useAppStore((s) => s.setKeymapPreset);
  const toggleHiddenFiles = useAppStore((s) => s.toggleHiddenFiles);
  const setIconSize = useAppStore((s) => s.setIconSize);
  const togglePluginEnabled = useAppStore((s) => s.togglePluginEnabled);

  return (
    <MotionModal
      open={open}
      onClose={() => setOpen(false)}
      ariaLabel="Settings"
      testId="settings-modal"
      className="wf-glass-panel w-full max-w-lg p-5 flex flex-col gap-5 max-h-[84vh] overflow-y-auto"
    >
      <div className="flex items-center justify-between">
        <div>
          <div className="wf-font-display text-[17px] font-semibold">Settings</div>
          <div className="text-[12px]" style={{ color: 'var(--wf-text-muted)' }}>
            Appearance, behavior, themes, and plugins
          </div>
        </div>
        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          aria-label="Close settings"
          onClick={() => setOpen(false)}
          className="wf-hover-btn w-7 h-7 rounded-full border-none bg-transparent cursor-pointer inline-flex items-center justify-center"
          style={{ color: 'var(--wf-icon-secondary)' }}
        >
          <X size={15} />
        </motion.button>
      </div>

      {/* Appearance */}
      <section className="flex flex-col gap-2">
        <div className="px-1 text-[11.5px] font-semibold" style={{ color: 'var(--wf-text-secondary)' }}>
          Appearance
        </div>
        <div className="wf-mac-group">
          <div className="wf-mac-row text-[13px]">
            <span className="font-medium">Color Mode</span>
            <MacSegmentedControl
              layoutId="wf-settings-mode-thumb"
              value={settings.colorMode}
              onChange={setColorMode}
              options={[
                { value: 'system', label: 'System' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
            />
          </div>
          <div className="wf-mac-row text-[13px]">
            <div>
              <div className="font-medium">Icon Size</div>
              <div className="text-[11.5px] tabular-nums" style={{ color: 'var(--wf-text-muted)' }}>
                {settings.iconSize}px · Ctrl/Cmd + Scroll in Icon View
              </div>
            </div>
            <input
              type="range"
              min={56}
              max={160}
              value={settings.iconSize}
              onChange={(e) => setIconSize(Number(e.target.value))}
              className="w-36"
            />
          </div>
          <div className="wf-mac-row text-[13px]">
            <div>
              <div className="font-medium">Show Hidden &amp; System Files</div>
              <div className="text-[11.5px]" style={{ color: 'var(--wf-text-muted)' }}>
                Shortcut: Ctrl+Shift+. or Ctrl+H
              </div>
            </div>
            <MacSwitch
              checked={settings.showHiddenFiles}
              onChange={() => void toggleHiddenFiles()}
              label="Show Hidden and System Files"
            />
          </div>
        </div>
      </section>

      {/* Keyboard */}
      <section className="flex flex-col gap-2">
        <div className="px-1 text-[11.5px] font-semibold" style={{ color: 'var(--wf-text-secondary)' }}>
          Keyboard
        </div>
        <div className="wf-mac-group">
          <div className="wf-mac-row text-[13px]">
            <div>
              <div className="font-medium">Keymap Preset</div>
              <div className="text-[11.5px]" style={{ color: 'var(--wf-text-muted)' }}>
                {settings.keymapPreset === 'windows'
                  ? 'Enter opens · F2 renames · F5 refreshes'
                  : 'Enter renames · Ctrl/⌘+O opens · F5 refreshes'}
              </div>
            </div>
            <MacSegmentedControl
              layoutId="wf-settings-keymap-thumb"
              value={settings.keymapPreset}
              onChange={setKeymapPreset}
              options={[
                { value: 'windows', label: 'Windows', testId: 'keymap-windows' },
                { value: 'macos', label: 'macOS', testId: 'keymap-macos' },
              ]}
            />
          </div>
        </div>
      </section>

      {/* Themes */}
      <section className="flex flex-col gap-2">
        <div className="px-1 text-[11.5px] font-semibold" style={{ color: 'var(--wf-text-secondary)' }}>
          Theme
        </div>
        <div className="wf-mac-group">
          {themes.map((t) => {
            const active = t.id === activeTheme.id;
            return (
              <motion.button
                key={t.id}
                type="button"
                whileTap={{ scale: 0.99 }}
                data-testid={`theme-option-${t.id}`}
                onClick={() => switchTheme(t.id)}
                className="wf-mac-row w-full text-left border-none bg-transparent cursor-pointer transition-colors"
                style={{
                  background: active ? 'var(--wf-accent-soft)' : 'transparent',
                  color: 'var(--wf-text-primary)',
                }}
              >
                <div>
                  <div className="text-[13px] font-medium">{t.name}</div>
                  <div className="text-[11.5px]" style={{ color: 'var(--wf-text-secondary)' }}>
                    Controls: {t.layout.controlsPosition} · Toolbar: {t.layout.toolbarStyle} · {t.layout.backdropBlur}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[10.5px] font-mono" style={{ color: 'var(--wf-text-muted)' }}>
                    {t.id}
                  </span>
                  {active && <Check size={15} style={{ color: 'var(--wf-text-primary)' }} />}
                </div>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* Plugins */}
      <section className="flex flex-col gap-2">
        <div className="px-1 text-[11.5px] font-semibold" style={{ color: 'var(--wf-text-secondary)' }}>
          Plugins
        </div>
        <div className="wf-mac-group">
          {plugins.length === 0 ? (
            <div className="wf-mac-row text-[12px]" style={{ color: 'var(--wf-text-muted)' }}>
              No UI plugins installed. Core shell integration runs natively.
            </div>
          ) : (
            plugins.map((p) => (
              <div key={p.manifest.id} className="wf-mac-row text-[13px]">
                <div className="min-w-0">
                  <div className="font-medium truncate">{p.manifest.name}</div>
                  <div className="text-[11.5px] truncate" style={{ color: 'var(--wf-text-secondary)' }}>
                    {p.manifest.id} v{p.manifest.version}
                  </div>
                </div>
                <MacSwitch
                  checked={p.enabled}
                  onChange={() => togglePluginEnabled(p.manifest.id)}
                  label={`Enable ${p.manifest.name}`}
                />
              </div>
            ))
          )}
        </div>
      </section>
    </MotionModal>
  );
};
