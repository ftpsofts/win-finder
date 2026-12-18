import React, { useEffect, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { FileEntry } from '@winfinder/shared-types';
import { useAppStore } from '../../stores/useAppStore';
import { FileIcon } from '../FileIcon';
import { formatBytes, formatDate, isFolderKind } from '../../utils/format';
import { wfClient } from '../../ipc/client';
import { startPointerOsDrag } from '../../hooks/useOsDrag';

interface GalleryViewProps {
  entries: FileEntry[];
}

export const GalleryView: React.FC<GalleryViewProps> = ({ entries }) => {
  const selectedPaths = useAppStore((s) => s.selectedPaths);
  const setSelection = useAppStore((s) => s.setSelection);
  const navigate = useAppStore((s) => s.navigate);
  const setQuickLookEntry = useAppStore((s) => s.setQuickLookEntry);
  const filmstripRef = useRef<HTMLDivElement>(null);

  const active = entries.find((e) => selectedPaths.includes(e.path)) ?? entries[0] ?? null;
  const [textPreview, setTextPreview] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  useEffect(() => {
    setTextPreview(null);
    setImageUrl(null);
    if (!active || isFolderKind(active.kind)) return;
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(active.extension)) {
      void wfClient.getThumbnail(active.path, 512).then((res) => {
        if (res) setImageUrl(`data:${res.mimeType};base64,${res.dataBase64}`);
      });
    } else if (active.mimeHint.startsWith('text/') || active.extension === 'json' || active.extension === 'wfnote') {
      void wfClient.readTextPreview(active.path, 8192).then(setTextPreview).catch(() => {});
    }
  }, [active]);

  const horizVirtualizer = useVirtualizer({
    horizontal: true,
    count: entries.length,
    getScrollElement: () => filmstripRef.current,
    estimateSize: () => 84,
    overscan: 8,
  });

  return (
    <div data-testid="gallery-view" className="flex flex-col flex-1 min-h-0">
      {/* Main Preview Stage */}
      <div className="flex-1 flex items-center justify-center gap-6 p-6 min-h-0 overflow-hidden">
        {active ? (
          <>
            <div
              onClick={() => setQuickLookEntry(active)}
              title="Click to open Quick Look"
              className="flex-1 h-full flex items-center justify-center p-4 overflow-auto cursor-pointer"
              style={{
                background: 'var(--wf-bg-surface)',
                border: '1px solid var(--wf-border-subtle)',
                borderRadius: 'var(--wf-radius-panel)',
              }}
            >
              {imageUrl ? (
                <img src={imageUrl} alt={active.name} className="max-h-full max-w-full rounded object-contain" />
              ) : textPreview ? (
                <pre
                  className="text-xs whitespace-pre-wrap w-full h-full overflow-auto m-0"
                  style={{ fontFamily: 'var(--wf-font-mono)', color: 'var(--wf-text-primary)' }}
                >
                  {textPreview}
                </pre>
              ) : (
                <FileIcon entry={active} size={112} />
              )}
            </div>
            <div className="w-64 shrink-0 flex flex-col gap-2 text-[13px]">
              <div className="wf-font-display text-[17px] font-semibold break-all">{active.name}</div>
              <div style={{ color: 'var(--wf-text-secondary)' }}>
                {isFolderKind(active.kind) ? 'Folder' : formatBytes(active.sizeBytes)}
              </div>
              <div
                className="p-3 flex flex-col gap-1.5 mt-2"
                style={{
                  background: 'var(--wf-bg-surface)',
                  border: '1px solid var(--wf-border-subtle)',
                  borderRadius: 'var(--wf-radius-control)',
                }}
              >
                <div className="flex justify-between">
                  <span style={{ color: 'var(--wf-text-muted)' }}>Modified</span>
                  <span>{formatDate(active.modifiedUnixMs)}</span>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: 'var(--wf-text-muted)' }}>MIME</span>
                  <span className="truncate max-w-[130px]">{active.mimeHint}</span>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="text-sm" style={{ color: 'var(--wf-text-muted)' }}>
            Empty folder
          </div>
        )}
      </div>

      {/* Virtualized Horizontal Filmstrip */}
      <div
        ref={filmstripRef}
        className="h-24 shrink-0 overflow-x-auto overflow-y-hidden px-3 py-2"
        style={{
          borderTop: '1px solid var(--wf-border-subtle)',
          background: 'var(--wf-bg-surface)',
        }}
      >
        <div style={{ width: horizVirtualizer.getTotalSize(), height: '100%', position: 'relative' }}>
          {horizVirtualizer.getVirtualItems().map((vItem) => {
            const entry = entries[vItem.index]!;
            const isActive = active?.path === entry.path;
            return (
              <button
                key={vItem.key}
                type="button"
                onPointerDown={(e) => startPointerOsDrag(e, [entry.path])}
                onClick={() => setSelection([entry.path], entry.path)}
                onDoubleClick={() => {
                  if (isFolderKind(entry.kind)) void navigate(entry.path);
                }}
                aria-selected={isActive}
                className="wf-hover-card absolute top-0 bottom-0 flex flex-col items-center justify-center gap-1 p-1.5 border-none cursor-pointer"
                style={{
                  left: vItem.start,
                  width: 76,
                  background: isActive ? 'var(--wf-bg-selection)' : 'transparent',
                  border: isActive ? '1px solid var(--wf-accent)' : '1px solid transparent',
                  borderRadius: 'var(--wf-radius-item)',
                }}
              >
                <FileIcon entry={entry} size={32} />
                <span className="text-[11.5px] font-medium truncate w-full text-center" style={{ color: 'var(--wf-text-primary)' }}>
                  {entry.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
