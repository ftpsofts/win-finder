import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { computeBatchRename, type BatchRenameMode } from '../utils/format';

export const BatchRenameModal: React.FC = () => {
  const open = useAppStore((s) => s.batchRenameOpen);
  const entries = useAppStore((s) => s.entries);
  const selectedPaths = useAppStore((s) => s.selectedPaths);
  const setOpen = useAppStore((s) => s.setBatchRenameOpen);
  const commit = useAppStore((s) => s.commitBatchRename);

  const [mode, setMode] = useState<BatchRenameMode>('replace');
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [addText, setAddText] = useState('');
  const [addPosition, setAddPosition] = useState<'prefix' | 'suffix'>('prefix');
  const [formatTemplate, setFormatTemplate] = useState('item-{n}');
  const [startIndex, setStartIndex] = useState(1);

  const targetEntries = useMemo(
    () => entries.filter((e) => selectedPaths.includes(e.path)),
    [entries, selectedPaths],
  );

  const preview = useMemo(
    () =>
      computeBatchRename(targetEntries, {
        mode,
        findText,
        replaceText,
        addText,
        addPosition,
        formatTemplate,
        startIndex,
      }),
    [targetEntries, mode, findText, replaceText, addText, addPosition, formatTemplate, startIndex],
  );

  if (!open) return null;

  const inputStyle: React.CSSProperties = {
    background: 'var(--wf-bg-content)',
    color: 'var(--wf-text-primary)',
    border: '1px solid var(--wf-border-subtle)',
    borderRadius: 'var(--wf-radius-control)',
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.34)' }}>
      <div className="wf-glass-panel w-full max-w-lg p-5 flex flex-col gap-4" style={{ boxShadow: 'var(--wf-shadow-modal)' }}>
        <div className="flex items-center justify-between">
          <div className="text-sm font-semibold">Batch Rename ({targetEntries.length} items)</div>
          <button type="button" onClick={() => setOpen(false)} className="border-none bg-transparent cursor-pointer" style={{ color: 'var(--wf-icon-secondary)' }}>
            <X size={16} />
          </button>
        </div>

        <select
          value={mode}
          onChange={(e) => setMode(e.target.value as BatchRenameMode)}
          className="px-2 py-1.5 text-xs"
          style={inputStyle}
        >
          <option value="replace">Replace Text</option>
          <option value="add">Add Text</option>
          <option value="format">Format with Counter</option>
        </select>

        {mode === 'replace' && (
          <div className="grid grid-cols-2 gap-2">
            <input value={findText} onChange={(e) => setFindText(e.target.value)} placeholder="Find…" className="px-2 py-1.5 text-xs" style={inputStyle} />
            <input value={replaceText} onChange={(e) => setReplaceText(e.target.value)} placeholder="Replace with…" className="px-2 py-1.5 text-xs" style={inputStyle} />
          </div>
        )}
        {mode === 'add' && (
          <div className="grid grid-cols-[1fr_140px] gap-2">
            <input value={addText} onChange={(e) => setAddText(e.target.value)} placeholder="Text to add…" className="px-2 py-1.5 text-xs" style={inputStyle} />
            <select value={addPosition} onChange={(e) => setAddPosition(e.target.value as 'prefix' | 'suffix')} className="px-2 py-1.5 text-xs" style={inputStyle}>
              <option value="prefix">Before name</option>
              <option value="suffix">After name</option>
            </select>
          </div>
        )}
        {mode === 'format' && (
          <div className="grid grid-cols-[1fr_100px] gap-2">
            <input value={formatTemplate} onChange={(e) => setFormatTemplate(e.target.value)} placeholder="Template ({name}, {n})" className="px-2 py-1.5 text-xs" style={inputStyle} />
            <input type="number" min={0} value={startIndex} onChange={(e) => setStartIndex(Number(e.target.value) || 0)} className="px-2 py-1.5 text-xs" style={inputStyle} />
          </div>
        )}

        <div className="max-h-40 overflow-y-auto p-2 flex flex-col gap-1 text-xs" style={{ background: 'var(--wf-bg-surface)', borderRadius: 'var(--wf-radius-control)' }}>
          {preview.slice(0, 20).map((p) => (
            <div key={p.entry.path} className="flex justify-between gap-2">
              <span className="truncate" style={{ color: 'var(--wf-text-muted)' }}>{p.entry.name}</span>
              <span>→</span>
              <span className="truncate font-medium">{p.nextName}</span>
            </div>
          ))}
        </div>

        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setOpen(false)} className="px-3 py-1.5 text-xs border-none cursor-pointer" style={{ background: 'var(--wf-bg-hover)', color: 'var(--wf-text-primary)', borderRadius: 'var(--wf-radius-control)' }}>
            Cancel
          </button>
          <button type="button" onClick={() => void commit(preview)} className="px-3 py-1.5 text-xs font-medium border-none cursor-pointer" style={{ background: 'var(--wf-accent)', color: 'var(--wf-text-on-accent)', borderRadius: 'var(--wf-radius-control)' }}>
            Rename All
          </button>
        </div>
      </div>
    </div>
  );
};
