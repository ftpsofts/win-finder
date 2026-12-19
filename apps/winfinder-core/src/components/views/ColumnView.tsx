import React, { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { FileEntry } from '@winfinder/shared-types';
import { useAppStore } from '../../stores/useAppStore';
import { FileIcon } from '../FileIcon';
import { formatBytes, formatDate, isFolderKind } from '../../utils/format';
import { wfClient } from '../../ipc/client';
import { startPointerOsDrag } from '../../hooks/useOsDrag';

interface ColumnViewProps {
  entries: FileEntry[];
}

export const ColumnView: React.FC<ColumnViewProps> = ({ entries }) => {
  const activeTab = useAppStore((s) => s.tabs.find((t) => t.id === s.activeTabId) ?? s.tabs[0]!);
  const columnMap = useAppStore((s) => s.columnEntriesByPath);
  const loadSubfolderChildren = useAppStore((s) => s.loadSubfolderChildren);
  const setSelection = useAppStore((s) => s.setSelection);
  const openEntry = useAppStore((s) => s.openEntry);
  const setQuickLookEntry = useAppStore((s) => s.setQuickLookEntry);

  const [chain, setChain] = useState<string[]>([activeTab.path]);
  const [selectedEntry, setSelectedEntry] = useState<FileEntry | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);

  useEffect(() => {
    setChain([activeTab.path]);
    setSelectedEntry(null);
    setPreviewText(null);
  }, [activeTab.path]);

  useEffect(() => {
    if (!selectedEntry || isFolderKind(selectedEntry.kind)) {
      setPreviewText(null);
      return;
    }
    if (selectedEntry.mimeHint.startsWith('text/') || selectedEntry.extension === 'json' || selectedEntry.extension === 'wfnote') {
      void wfClient.readTextPreview(selectedEntry.path, 4096).then(setPreviewText).catch(() => setPreviewText(null));
    } else {
      setPreviewText(null);
    }
  }, [selectedEntry]);

  return (
    <div data-testid="column-view" className="flex flex-1 min-h-0 overflow-x-auto">
      {chain.map((colPath, colIdx) => {
        const list = colIdx === 0 ? entries : (columnMap[colPath] ?? []);
        return (
          <div
            key={colPath}
            className="w-60 shrink-0 overflow-y-auto p-1.5 flex flex-col gap-0.5"
            style={{ borderRight: '1px solid var(--wf-border-subtle)' }}
          >
            {list.map((entry) => {
              const isSelected = selectedEntry?.path === entry.path || chain[colIdx + 1] === entry.path;
              const isFolder = isFolderKind(entry.kind);
              return (
                <button
                  key={entry.path}
                  type="button"
                  onPointerDown={(e) => startPointerOsDrag(e, [entry.path])}
                  onClick={() => {
                    setSelectedEntry(entry);
                    setSelection([entry.path], entry.path);
                    if (isFolder) {
                      setChain([...chain.slice(0, colIdx + 1), entry.path]);
                      void loadSubfolderChildren(entry.path);
                    } else {
                      setChain(chain.slice(0, colIdx + 1));
                    }
                  }}
                  onDoubleClick={() => openEntry(entry)}
                  aria-selected={isSelected}
                  className="wf-hover-item flex items-center gap-2 px-2.5 py-1.5 text-left text-[13px] font-medium border-none cursor-pointer w-full"
                  style={{
                    background: isSelected ? 'var(--wf-bg-selection)' : 'transparent',
                    color: 'var(--wf-text-primary)',
                    borderRadius: 'var(--wf-radius-item)',
                  }}
                >
                  <FileIcon entry={entry} size={15} />
                  <span className="truncate flex-1">{entry.name}</span>
                  {isFolder && <ChevronRight size={13} style={{ color: 'var(--wf-icon-secondary)' }} />}
                </button>
              );
            })}
          </div>
        );
      })}

      {/* Preview Inspector */}
      <div className="flex-1 min-w-[260px] p-5 flex flex-col items-center gap-3 overflow-y-auto">
        {selectedEntry ? (
          <>
            <div className="py-4">
              <FileIcon entry={selectedEntry} size={72} />
            </div>
            <div className="wf-font-display text-[16px] font-semibold text-center break-all">{selectedEntry.name}</div>
            <div className="text-[13px] tabular-nums" style={{ color: 'var(--wf-text-secondary)' }}>
              {isFolderKind(selectedEntry.kind) ? 'Folder' : formatBytes(selectedEntry.sizeBytes)}
            </div>
            <div
              className="w-full max-w-sm mt-2 p-3 text-xs flex flex-col gap-1.5"
              style={{
                background: 'var(--wf-bg-surface)',
                border: '1px solid var(--wf-border-subtle)',
                borderRadius: 'var(--wf-radius-panel)',
              }}
            >
              <div className="flex justify-between">
                <span style={{ color: 'var(--wf-text-muted)' }}>Modified</span>
                <span>{formatDate(selectedEntry.modifiedUnixMs)}</span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: 'var(--wf-text-muted)' }}>Kind</span>
                <span className="uppercase">{selectedEntry.extension || selectedEntry.kind}</span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: 'var(--wf-text-muted)' }}>Hidden</span>
                <span>{selectedEntry.attributes.hidden ? 'Yes' : 'No'}</span>
              </div>
            </div>
            {previewText && (
              <pre
                className="w-full max-w-sm p-3 text-[11px] overflow-auto max-h-48 whitespace-pre-wrap"
                style={{
                  background: 'var(--wf-bg-surface)',
                  border: '1px solid var(--wf-border-subtle)',
                  borderRadius: 'var(--wf-radius-control)',
                  fontFamily: 'var(--wf-font-mono)',
                }}
              >
                {previewText}
              </pre>
            )}
            <button
              type="button"
              onClick={() => setQuickLookEntry(selectedEntry)}
              className="px-3 py-1.5 text-xs font-medium border-none cursor-pointer"
              style={{
                background: 'var(--wf-accent)',
                color: 'var(--wf-text-on-accent)',
                borderRadius: 'var(--wf-radius-control)',
              }}
            >
              Quick Look
            </button>
          </>
        ) : (
          <div className="text-xs my-auto" style={{ color: 'var(--wf-text-muted)' }}>
            Select an item to preview details
          </div>
        )}
      </div>
    </div>
  );
};
