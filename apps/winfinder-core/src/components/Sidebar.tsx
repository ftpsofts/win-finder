import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Download,
  FileText,
  FolderCode,
  HardDrive,
  Home,
  Image as ImageIcon,
  Monitor,
  Server,
  Terminal,
  Trash2,
} from 'lucide-react';
import { COLOR_TAGS, type ColorTag } from '@winfinder/shared-types';
import { useAppStore } from '../stores/useAppStore';
import { formatBytes } from '../utils/format';

function sidebarIcon(kind: string) {
  switch (kind) {
    case 'home':
      return <Home size={15} />;
    case 'desktop':
    case 'thisPc':
      return <Monitor size={15} />;
    case 'downloads':
      return <Download size={15} />;
    case 'documents':
      return <FileText size={15} />;
    case 'pictures':
      return <ImageIcon size={15} />;
    case 'recycleBin':
      return <Trash2 size={15} />;
    case 'wsl':
      return <Terminal size={15} />;
    case 'folder-code':
      return <FolderCode size={15} />;
    default:
      return <HardDrive size={15} />;
  }
}

export const Sidebar: React.FC = () => {
  const visible = useAppStore((s) => s.settings.sidebarVisible);
  const width = useAppStore((s) => s.settings.sidebarWidth);
  const virtualFolders = useAppStore((s) => s.virtualFolders);
  const volumes = useAppStore((s) => s.volumes);
  const activeTab = useAppStore((s) => s.tabs.find((t) => t.id === s.activeTabId) ?? s.tabs[0]!);
  const navigate = useAppStore((s) => s.navigate);
  const setTagFilter = useAppStore((s) => s.setTagFilter);
  const setFtpPanel = useAppStore((s) => s.setFtpPanel);
  const setSshPanel = useAppStore((s) => s.setSshPanel);
  const ftpEnabled = useAppStore((s) =>
    s.plugins.some((p) => p.manifest.id === 'ftp-client' && p.enabled),
  );
  const sshEnabled = useAppStore((s) =>
    s.plugins.some((p) => p.manifest.id === 'ssh-client' && p.enabled),
  );

  const itemStyle = (active: boolean): React.CSSProperties => ({
    background: active ? 'var(--wf-bg-selection)' : 'transparent',
    color: active ? 'var(--wf-text-primary)' : 'var(--wf-text-secondary)',
    fontWeight: active ? 600 : 400,
    borderRadius: 'var(--wf-radius-item)',
  });

  const tagColor = (tag: ColorTag) => `var(--wf-tag-${tag})`;

  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.aside
          key="sidebar"
          initial={{ opacity: 0, x: -16 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -16 }}
          transition={{ type: 'spring', stiffness: 460, damping: 38 }}
          data-testid="sidebar"
          className="wf-sidebar flex flex-col gap-4 py-3 px-2.5 overflow-y-auto shrink-0"
          style={{ width }}
        >
          {/* Favorites / Locations */}
          <section>
            <div
              className="wf-font-display px-2.5 pb-1.5 text-[11.5px] font-semibold tracking-wider uppercase"
              style={{ color: 'var(--wf-text-muted)' }}
            >
              Favorites
            </div>
            <div className="flex flex-col gap-0.5">
              {virtualFolders.map((vf) => {
                const active = activeTab.path === vf.path && !activeTab.activeTagFilter;
                return (
                  <motion.button
                    key={vf.id}
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    data-testid={`sidebar-${vf.id}`}
                    onClick={() => void navigate(vf.path)}
                    aria-selected={active}
                    className="wf-focusable wf-hover-item flex items-center gap-2.5 px-2.5 py-1.5 text-left text-[13.5px] font-medium w-full border-none cursor-pointer"
                    style={itemStyle(active)}
                  >
                    <span style={{ color: active ? 'var(--wf-text-primary)' : 'var(--wf-icon-secondary)' }}>
                      {sidebarIcon(vf.kind)}
                    </span>
                    <span className="truncate flex-1">{vf.name}</span>
                  </motion.button>
                );
              })}
            </div>
          </section>

          {/* Volumes */}
          <section>
            <div
              className="wf-font-display px-2.5 pb-1.5 text-[11.5px] font-semibold tracking-wider uppercase"
              style={{ color: 'var(--wf-text-muted)' }}
            >
              Locations
            </div>
            <div className="flex flex-col gap-1">
              {volumes.map((vol) => {
                const active = activeTab.path === vol.mountPath;
                const usedPct =
                  vol.totalBytes > 0
                    ? Math.min(100, Math.round(((vol.totalBytes - vol.freeBytes) / vol.totalBytes) * 100))
                    : 0;
                return (
                  <motion.button
                    key={vol.id}
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    onClick={() => void navigate(vol.mountPath)}
                    aria-selected={active}
                    className="wf-focusable wf-hover-item flex flex-col gap-1 px-2.5 py-1.5 text-left w-full border-none cursor-pointer"
                    style={itemStyle(active)}
                  >
                    <div className="flex items-center gap-2 w-full">
                      <span style={{ color: active ? 'var(--wf-text-primary)' : 'var(--wf-icon-secondary)' }}>
                        {sidebarIcon(vol.kind === 'wsl' ? 'wsl' : 'drive')}
                      </span>
                      <span className="truncate text-[13px] font-medium flex-1">{vol.name}</span>
                    </div>
                    {vol.totalBytes > 0 && (
                      <div className="pl-6 w-full">
                        <div
                          className="h-1.5 rounded-full overflow-hidden"
                          style={{ background: 'var(--wf-border-subtle)' }}
                        >
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{ width: `${usedPct}%`, background: 'var(--wf-accent)' }}
                          />
                        </div>
                        <div className="text-[11.5px] mt-1 tabular-nums" style={{ color: 'var(--wf-text-muted)' }}>
                          {formatBytes(vol.freeBytes)} free of {formatBytes(vol.totalBytes)}
                        </div>
                      </div>
                    )}
                  </motion.button>
                );
              })}
            </div>
          </section>

          {/* Remote Connections (FTP / SSH plugins) */}
          {(ftpEnabled || sshEnabled) && (
            <section>
              <div
                className="wf-font-display px-2.5 pb-1.5 text-[11.5px] font-semibold tracking-wider uppercase"
                style={{ color: 'var(--wf-text-muted)' }}
              >
                Remote
              </div>
              <div className="flex flex-col gap-0.5">
                {ftpEnabled && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    data-testid="sidebar-ftp-client"
                    onClick={() => setFtpPanel({ open: true })}
                    className="wf-focusable wf-hover-item flex items-center gap-2.5 px-2.5 py-1.5 text-left text-[13px] font-medium w-full border-none cursor-pointer"
                    style={itemStyle(false)}
                  >
                    <span style={{ color: 'var(--wf-icon-secondary)' }}>
                      <Server size={15} />
                    </span>
                    <span className="truncate flex-1">FTP / FTPS</span>
                  </motion.button>
                )}
                {sshEnabled && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    data-testid="sidebar-ssh-client"
                    onClick={() => setSshPanel({ open: true })}
                    className="wf-focusable wf-hover-item flex items-center gap-2.5 px-2.5 py-1.5 text-left text-[13px] font-medium w-full border-none cursor-pointer"
                    style={itemStyle(false)}
                  >
                    <span style={{ color: 'var(--wf-icon-secondary)' }}>
                      <Terminal size={15} />
                    </span>
                    <span className="truncate flex-1">SSH / SFTP</span>
                  </motion.button>
                )}
              </div>
            </section>
          )}

          {/* Tags */}
          <section>
            <div
              className="wf-font-display px-2.5 pb-1.5 text-[11.5px] font-semibold tracking-wider uppercase"
              style={{ color: 'var(--wf-text-muted)' }}
            >
              Tags
            </div>
            <div className="flex flex-col gap-0.5">
              {COLOR_TAGS.map((tag) => {
                const active = activeTab.activeTagFilter === tag;
                return (
                  <motion.button
                    key={tag}
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    data-testid={`sidebar-tag-${tag}`}
                    aria-pressed={active}
                    onClick={() => setTagFilter(active ? null : tag)}
                    className="wf-focusable wf-hover-item flex items-center gap-2.5 px-2.5 py-1.5 text-left text-[13px] font-medium w-full border-none cursor-pointer capitalize"
                    style={itemStyle(active)}
                  >
                    <span
                      className="wf-hover-tag-dot w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        background: tagColor(tag),
                        boxShadow: active ? '0 0 0 2px var(--wf-text-primary)' : 'none',
                      }}
                    />
                    <span>{tag}</span>
                  </motion.button>
                );
              })}
            </div>
          </section>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
