import React, { useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { FileEntry } from '@winfinder/shared-types';
import { useAppStore } from '../../stores/useAppStore';
import { FileIcon } from '../FileIcon';
import { InlineRenameInput } from '../InlineRenameInput';
import { isFolderKind, isMediaFile } from '../../utils/format';
import { isTauriRuntime } from '../../ipc/client';
import { startPointerOsDrag, wasRecentOsDrag } from '../../hooks/useOsDrag';

interface ViewProps {
  entries: FileEntry[];
}

export const IconView: React.FC<ViewProps> = ({ entries }) => {
  const iconSize = useAppStore((s) => s.settings.iconSize);
  const selectedPaths = useAppStore((s) => s.selectedPaths);
  const renamingPath = useAppStore((s) => s.renamingPath);
  const focused = useAppStore((s) => s.focused);
  const setSelection = useAppStore((s) => s.setSelection);
  const navigate = useAppStore((s) => s.navigate);
  const openEntry = useAppStore((s) => s.openEntry);
  const openContextMenu = useAppStore((s) => s.openContextMenu);
  const moveEntriesToFolder = useAppStore((s) => s.moveEntriesToFolder);
  const setQuickLookEntry = useAppStore((s) => s.setQuickLookEntry);

  const parentRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(900);
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const springTimerRef = useRef<number | null>(null);
  const quickLookTimerRef = useRef<number | null>(null);

  React.useEffect(() => () => {
    if (quickLookTimerRef.current !== null) window.clearTimeout(quickLookTimerRef.current);
  }, []);

  React.useEffect(() => {
    const el = parentRef.current;
    if (!el) return;
    const obs = new ResizeObserver((items) => {
      for (const item of items) {
        setContainerWidth(Math.max(240, item.contentRect.width));
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const iconBoxHeight = Math.max(36, Math.round(iconSize * 0.72));
  const iconGlyphSize = Math.max(32, Math.round(iconSize * 0.62));
  const cellWidth = Math.max(96, iconSize + 36);
  const cellHeight = iconBoxHeight + 64;
  const cols = Math.max(1, Math.floor((containerWidth - 24) / cellWidth));
  const rowCount = Math.ceil(entries.length / cols);

  const selectedSet = useMemo(() => new Set(selectedPaths), [selectedPaths]);

  const rowVirtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => parentRef.current,
    estimateSize: () => cellHeight,
    overscan: 4,
  });

  // Re-measure cached row heights immediately when Ctrl/Cmd+scroll resizes icons.
  React.useEffect(() => {
    rowVirtualizer.measure();
  }, [cellHeight, rowVirtualizer]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || e.target !== parentRef.current) return;
    setSelection([]);
    const rect = parentRef.current!.getBoundingClientRect();
    dragStartRef.current = {
      x: e.clientX - rect.left + parentRef.current!.scrollLeft,
      y: e.clientY - rect.top + parentRef.current!.scrollTop,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragStartRef.current || !parentRef.current) return;
    const rect = parentRef.current.getBoundingClientRect();
    const curX = e.clientX - rect.left + parentRef.current.scrollLeft;
    const curY = e.clientY - rect.top + parentRef.current.scrollTop;
    const sx = dragStartRef.current.x;
    const sy = dragStartRef.current.y;
    const box = {
      x: Math.min(sx, curX),
      y: Math.min(sy, curY),
      w: Math.abs(curX - sx),
      h: Math.abs(curY - sy),
    };
    setMarquee(box);

    // Compute intersecting grid cells for instant rubber-band selection
    const startCol = Math.max(0, Math.floor((box.x - 12) / cellWidth));
    const endCol = Math.min(cols - 1, Math.floor((box.x + box.w - 12) / cellWidth));
    const startRow = Math.max(0, Math.floor((box.y - 12) / cellHeight));
    const endRow = Math.min(rowCount - 1, Math.floor((box.y + box.h - 12) / cellHeight));
    const hits: string[] = [];
    for (let r = startRow; r <= endRow; r++) {
      for (let c = startCol; c <= endCol; c++) {
        const idx = r * cols + c;
        const item = entries[idx];
        if (item) hits.push(item.path);
      }
    }
    setSelection(hits);
  };

  const handleMouseUp = () => {
    dragStartRef.current = null;
    setMarquee(null);
  };

  return (
    <div
      ref={parentRef}
      data-testid="icon-view"
      className="flex-1 overflow-auto relative p-3"
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onContextMenu={(e) => {
        if (e.target === parentRef.current) {
          e.preventDefault();
          openContextMenu(e.clientX, e.clientY, [], true);
        }
      }}
    >
      <div
        style={{
          height: rowVirtualizer.getTotalSize(),
          width: '100%',
          position: 'relative',
        }}
      >
        {rowVirtualizer.getVirtualItems().map((vRow) => {
          const start = vRow.index * cols;
          const slice = entries.slice(start, start + cols);
          return (
            <div
              key={vRow.key}
              className="grid gap-1 absolute left-0 right-0"
              style={{
                top: vRow.start,
                height: cellHeight,
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              }}
            >
              {slice.map((entry) => {
                const selected = selectedSet.has(entry.path);
                const isRenaming = renamingPath === entry.path;
                const isFolder = isFolderKind(entry.kind);
                return (
                  <div
                    key={entry.path}
                    role="option"
                    aria-selected={selected}
                    draggable={!isTauriRuntime()}
                    data-wf-drop-dir={isFolder ? entry.path : undefined}
                    data-testid={`entry-${entry.name}`}
                    onPointerDown={(e) => {
                      const payload = selectedSet.has(entry.path) ? selectedPaths : [entry.path];
                      startPointerOsDrag(e, payload);
                    }}
                    onDragStart={(e) => {
                      const payload = selectedSet.has(entry.path) ? selectedPaths : [entry.path];
                      e.dataTransfer.setData('application/x-winfinder-paths', JSON.stringify(payload));
                    }}
                    onDragOver={(e) => {
                      if (!isFolder) return;
                      e.preventDefault();
                      if (springTimerRef.current === null) {
                        springTimerRef.current = window.setTimeout(() => {
                          void navigate(entry.path);
                          springTimerRef.current = null;
                        }, 650);
                      }
                    }}
                    onDragLeave={() => {
                      if (springTimerRef.current !== null) {
                        window.clearTimeout(springTimerRef.current);
                        springTimerRef.current = null;
                      }
                    }}
                    onDrop={(e) => {
                      if (springTimerRef.current !== null) {
                        window.clearTimeout(springTimerRef.current);
                        springTimerRef.current = null;
                      }
                      if (!isFolder) return;
                      e.preventDefault();
                      const raw = e.dataTransfer.getData('application/x-winfinder-paths');
                      if (raw) {
                        const paths = JSON.parse(raw) as string[];
                        const filtered = paths.filter((p) => p !== entry.path);
                        if (filtered.length > 0) void moveEntriesToFolder(filtered, entry.path);
                      }
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (quickLookTimerRef.current !== null) {
                        window.clearTimeout(quickLookTimerRef.current);
                        quickLookTimerRef.current = null;
                      }
                      if (wasRecentOsDrag()) return;
                      if (e.ctrlKey || e.metaKey) {
                        const next = selected
                          ? selectedPaths.filter((p) => p !== entry.path)
                          : [...selectedPaths, entry.path];
                        setSelection(next, entry.path);
                      } else {
                        setSelection([entry.path], entry.path);
                        // Wait past double-click window so double-clicking media opens the default handler.
                        if (isMediaFile(entry) && e.detail < 2) {
                          quickLookTimerRef.current = window.setTimeout(() => {
                            quickLookTimerRef.current = null;
                            setQuickLookEntry(entry);
                          }, 240);
                        }
                      }
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (quickLookTimerRef.current !== null) {
                        window.clearTimeout(quickLookTimerRef.current);
                        quickLookTimerRef.current = null;
                      }
                      openEntry(entry);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const group = selected
                        ? entries.filter((x) => selectedSet.has(x.path))
                        : [entry];
                      if (!selected) setSelection([entry.path], entry.path);
                      openContextMenu(e.clientX, e.clientY, group, false);
                    }}
                    className="wf-hover-card flex flex-col items-center justify-start gap-1.5 p-2 cursor-default select-none"
                    style={{
                      borderRadius: 'var(--wf-radius-item)',
                      opacity: entry.attributes.hidden ? 0.65 : 1,
                      background: selected
                        ? focused
                          ? 'var(--wf-bg-selection)'
                          : 'var(--wf-bg-selection-inactive)'
                        : 'transparent',
                    }}
                  >
                    <div
                      className="wf-card-icon flex items-center justify-center"
                      style={{ height: iconBoxHeight }}
                    >
                      <FileIcon entry={entry} size={iconGlyphSize} />
                    </div>
                    {isRenaming ? (
                      <InlineRenameInput entry={entry} className="px-1 py-0 text-xs text-center w-full outline-none" />
                    ) : (
                      <div className="flex items-center gap-1 max-w-full">
                        {entry.tags.map((t) => (
                          <span
                            key={t}
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ background: `var(--wf-tag-${t})` }}
                          />
                        ))}
                        <span
                          className="text-[13px] font-medium leading-snug text-center line-clamp-2 break-all"
                          style={{ color: 'var(--wf-text-primary)' }}
                        >
                          {entry.name}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      {marquee && (
        <div
          className="wf-marquee"
          style={{
            left: marquee.x,
            top: marquee.y,
            width: marquee.w,
            height: marquee.h,
          }}
        />
      )}
    </div>
  );
};
