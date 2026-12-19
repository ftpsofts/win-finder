import React, { useMemo, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight } from 'lucide-react';
import type { FileEntry, SortField } from '@winfinder/shared-types';
import { useAppStore } from '../../stores/useAppStore';
import { FileIcon } from '../FileIcon';
import { InlineRenameInput } from '../InlineRenameInput';
import { formatBytes, formatDate, isFolderKind, isMediaFile } from '../../utils/format';
import { isTauriRuntime } from '../../ipc/client';
import { startPointerOsDrag, wasRecentOsDrag } from '../../hooks/useOsDrag';

interface FlatRow {
  entry: FileEntry;
  depth: number;
}

interface ListViewProps {
  entries: FileEntry[];
}

export const ListView: React.FC<ListViewProps> = ({ entries }) => {
  const tab = useAppStore((s) => s.tabs.find((t) => t.id === s.activeTabId) ?? s.tabs[0]!);
  const selectedPaths = useAppStore((s) => s.selectedPaths);
  const renamingPath = useAppStore((s) => s.renamingPath);
  const focused = useAppStore((s) => s.focused);
  const expanded = useAppStore((s) => s.expandedListPaths);

  const setSort = useAppStore((s) => s.setSort);
  const setSelection = useAppStore((s) => s.setSelection);
  const openEntry = useAppStore((s) => s.openEntry);
  const toggleListExpand = useAppStore((s) => s.toggleListExpand);
  const openContextMenu = useAppStore((s) => s.openContextMenu);
  const moveEntriesToFolder = useAppStore((s) => s.moveEntriesToFolder);
  const setQuickLookEntry = useAppStore((s) => s.setQuickLookEntry);

  const parentRef = useRef<HTMLDivElement>(null);
  const quickLookTimerRef = useRef<number | null>(null);
  React.useEffect(() => () => {
    if (quickLookTimerRef.current !== null) window.clearTimeout(quickLookTimerRef.current);
  }, []);
  const selectedSet = useMemo(() => new Set(selectedPaths), [selectedPaths]);

  // Flatten top-level entries plus any expanded subfolder disclosure children
  const rows = useMemo<FlatRow[]>(() => {
    const out: FlatRow[] = [];
    const append = (items: FileEntry[], depth: number) => {
      for (const item of items) {
        out.push({ entry: item, depth });
        const children = expanded[item.path];
        if (children && depth < 4) {
          append(children, depth + 1);
        }
      }
    };
    append(entries, 0);
    return out;
  }, [entries, expanded]);

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 36,
    overscan: 12,
  });

  const sortHeader = (field: SortField, label: string, alignRight = false) => {
    const active = tab.sortField === field;
    return (
      <button
        type="button"
        onClick={() => setSort(field)}
        className={`wf-font-display flex items-center gap-1 border-none bg-transparent cursor-pointer text-[12px] font-semibold p-0 ${alignRight ? 'justify-end w-full' : ''}`}
        style={{ color: active ? 'var(--wf-text-primary)' : 'var(--wf-text-secondary)' }}
      >
        <span>{label}</span>
        {active &&
          (tab.sortDirection === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
      </button>
    );
  };

  return (
    <div className="flex flex-col flex-1 min-h-0" data-testid="list-view">
      {/* Column Header */}
      <div
        className="grid grid-cols-[minmax(220px,1fr)_185px_100px_105px_95px] gap-2.5 px-3.5 py-2 shrink-0"
        style={{
          borderBottom: '1px solid var(--wf-border-subtle)',
          background: 'var(--wf-bg-surface)',
        }}
      >
        <div>{sortHeader('name', 'Name')}</div>
        <div>{sortHeader('modified', 'Date Modified')}</div>
        <div>{sortHeader('size', 'Size', true)}</div>
        <div>{sortHeader('kind', 'Kind')}</div>
        <div className="wf-font-display text-[12px] font-semibold text-right" style={{ color: 'var(--wf-text-secondary)' }}>
          Attrs
        </div>
      </div>

      {/* Virtualized Rows */}
      <div
        ref={parentRef}
        className="flex-1 overflow-auto"
        onClick={() => setSelection([])}
        onContextMenu={(e) => {
          if (e.target === parentRef.current) {
            e.preventDefault();
            openContextMenu(e.clientX, e.clientY, [], true);
          }
        }}
      >
        <div style={{ height: rowVirtualizer.getTotalSize(), position: 'relative', width: '100%' }}>
          {rowVirtualizer.getVirtualItems().map((vRow) => {
            const row = rows[vRow.index]!;
            const { entry, depth } = row;
            const selected = selectedSet.has(entry.path);
            const isFolder = isFolderKind(entry.kind);
            const isExpanded = Boolean(expanded[entry.path]);
            const isRenaming = renamingPath === entry.path;

            const attrs = [
              entry.attributes.hidden ? 'H' : '',
              entry.attributes.system ? 'S' : '',
              entry.attributes.readOnly ? 'R' : '',
              entry.attributes.compressed ? 'C' : '',
              entry.attributes.encrypted ? 'E' : '',
              entry.attributes.reparsePoint ? 'L' : '',
            ]
              .filter(Boolean)
              .join('');

            return (
              <div
                key={entry.path}
                role="row"
                aria-selected={selected}
                draggable={!isTauriRuntime()}
                data-wf-drop-dir={isFolder ? entry.path : undefined}
                data-testid={`entry-${entry.name}`}
                onPointerDown={(e) => {
                  const payload = selected ? selectedPaths : [entry.path];
                  startPointerOsDrag(e, payload);
                }}
                onDragStart={(e) => {
                  const payload = selected ? selectedPaths : [entry.path];
                  e.dataTransfer.setData('application/x-winfinder-paths', JSON.stringify(payload));
                }}
                onDragOver={(e) => {
                  if (isFolder) e.preventDefault();
                }}
                onDrop={(e) => {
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
                className={`wf-hover-item ${vRow.index % 2 === 1 ? 'wf-hover-row-alt' : ''} grid grid-cols-[minmax(220px,1fr)_185px_100px_105px_95px] gap-2.5 items-center px-3.5 absolute left-0 right-0 text-[13.5px]`}
                style={{
                  top: vRow.start,
                  height: vRow.size,
                  opacity: entry.attributes.hidden ? 0.65 : 1,
                  background: selected
                    ? focused
                      ? 'var(--wf-bg-selection)'
                      : 'var(--wf-bg-selection-inactive)'
                    : vRow.index % 2 === 1
                      ? 'var(--wf-bg-hover)'
                      : 'transparent',
                  borderRadius: '4px',
                }}
              >
                {/* Name + Disclosure Triangle + Tags */}
                <div
                  className="flex items-center gap-1.5 min-w-0"
                  style={{ paddingLeft: depth * 18 }}
                >
                  {isFolder ? (
                    <button
                      type="button"
                      aria-label={isExpanded ? 'Collapse folder' : 'Expand folder'}
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleListExpand(entry.path);
                      }}
                      className="border-none bg-transparent cursor-pointer p-0 flex items-center shrink-0"
                      style={{ color: 'var(--wf-icon-secondary)' }}
                    >
                      {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </button>
                  ) : (
                    <span className="w-[13px] shrink-0" />
                  )}
                  <FileIcon entry={entry} size={18} />
                  {isRenaming ? (
                    <InlineRenameInput entry={entry} />
                  ) : (
                    <span className="truncate flex-1 font-medium" style={{ color: 'var(--wf-text-primary)' }}>
                      {entry.name}
                    </span>
                  )}
                  {entry.tags.length > 0 && (
                    <span className="flex items-center gap-1 shrink-0">
                      {entry.tags.map((t) => (
                        <span
                          key={t}
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ background: `var(--wf-tag-${t})` }}
                        />
                      ))}
                    </span>
                  )}
                </div>

                <div className="truncate text-[13px] tabular-nums" style={{ color: 'var(--wf-text-secondary)' }}>
                  {formatDate(entry.modifiedUnixMs)}
                </div>
                <div className="text-right text-[13px] tabular-nums" style={{ color: 'var(--wf-text-secondary)' }}>
                  {isFolder ? '—' : formatBytes(entry.sizeBytes)}
                </div>
                <div className="truncate text-[13px] capitalize" style={{ color: 'var(--wf-text-secondary)' }}>
                  {isFolder ? 'Folder' : entry.extension ? `${entry.extension.toUpperCase()} File` : 'File'}
                </div>
                <div
                  className="wf-font-mono text-right text-[11.5px] font-medium"
                  style={{ color: 'var(--wf-text-muted)' }}
                >
                  {attrs || entry.attributes.posixMode || '—'}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
