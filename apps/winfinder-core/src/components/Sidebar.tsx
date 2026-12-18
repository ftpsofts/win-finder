import React from 'react';
import {
  Download,
  FileText,
  FolderCode,
  HardDrive,
  Home,
  Image as ImageIcon,
  Monitor,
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

  if (!visible) return null;

  const itemBtn = (active: boolean): React.CSSProperties => ({
    background: active ? 'var(--wf-bg-selection)' : 'transparent',
    color: active ? 'var(--wf-text-primary)' : 'var(--wf-text-secondary)',
    borderRadius: 'var(--wf-radius-item)',
  });

  const tagColor = (tag: ColorTag) => `var(--wf-tag-${tag})`;

  return (
    <aside
      data-testid="sidebar"
      className="wf-sidebar flex flex-col gap-4 py-3 px-2.5 overflow-y-auto shrink-0"
      style={{ width }}
    >
      {/* Favorites / Locations */}
      <section>
        <div
          className="px-2 pb-1 text-[11px] font-semibold tracking-wide uppercase"
          style={{ color: 'var(--wf-text-muted)' }}
        >
          Favorites
        </div>
        <div className="flex flex-col gap-0.5">
          {virtualFolders.map((vf) => {
            const active = activeTab.path === vf.path && !activeTab.activeTagFilter;
            return (
              <button
                key={vf.id}
                type="button"
                data-testid={`sidebar-${vf.id}`}
                onClick={() => void navigate(vf.path)}
                className="wf-focusable flex items-center gap-2 px-2 py-1.5 text-left text-[13px] w-full border-none cursor-pointer transition-colors"
                style={itemBtn(active)}
              >
                <span style={{ color: active ? 'var(--wf-accent)' : 'var(--wf-icon-secondary)' }}>
                  {sidebarIcon(vf.kind)}
                </span>
                <span className="truncate flex-1">{vf.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Volumes */}
      <section>
        <div
          className="px-2 pb-1 text-[11px] font-semibold tracking-wide uppercase"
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
              <button
                key={vol.id}
                type="button"
                onClick={() => void navigate(vol.mountPath)}
                className="wf-focusable flex flex-col gap-1 px-2 py-1.5 text-left w-full border-none cursor-pointer transition-colors"
                style={itemBtn(active)}
              >
                <div className="flex items-center gap-2 w-full">
                  <span style={{ color: 'var(--wf-icon-secondary)' }}>
                    {sidebarIcon(vol.kind === 'wsl' ? 'wsl' : 'drive')}
                  </span>
                  <span className="truncate text-[12px] font-medium flex-1">{vol.name}</span>
                </div>
                {vol.totalBytes > 0 && (
                  <div className="pl-6 w-full">
                    <div
                      className="h-1 rounded-full overflow-hidden"
                      style={{ background: 'var(--wf-border-subtle)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${usedPct}%`, background: 'var(--wf-accent)' }}
                      />
                    </div>
                    <div className="text-[10px] mt-0.5" style={{ color: 'var(--wf-text-muted)' }}>
                      {formatBytes(vol.freeBytes)} free of {formatBytes(vol.totalBytes)}
                    </div>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Tags */}
      <section>
        <div
          className="px-2 pb-1 text-[11px] font-semibold tracking-wide uppercase"
          style={{ color: 'var(--wf-text-muted)' }}
        >
          Tags
        </div>
        <div className="flex flex-col gap-0.5">
          {COLOR_TAGS.map((tag) => {
            const active = activeTab.activeTagFilter === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setTagFilter(active ? null : tag)}
                className="wf-focusable flex items-center gap-2 px-2 py-1 text-left text-[12px] w-full border-none cursor-pointer capitalize transition-colors"
                style={itemBtn(active)}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ background: tagColor(tag) }}
                />
                <span>{tag}</span>
              </button>
            );
          })}
        </div>
      </section>
    </aside>
  );
};
