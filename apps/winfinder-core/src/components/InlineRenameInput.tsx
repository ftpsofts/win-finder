import React, { useEffect, useRef, useState } from 'react';
import { isFolderKind, renameSelectionRange } from '../utils/format';
import type { FileEntry } from '@winfinder/shared-types';
import { useAppStore } from '../stores/useAppStore';

interface InlineRenameInputProps {
  entry: FileEntry;
  className?: string;
}

export const InlineRenameInput: React.FC<InlineRenameInputProps> = ({ entry, className }) => {
  const commitRename = useAppStore((s) => s.commitRename);
  const cancelRename = useAppStore((s) => s.cancelRename);
  const [value, setValue] = useState(entry.name);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const [start, end] = renameSelectionRange(entry.name, isFolderKind(entry.kind));
    el.setSelectionRange(start, end);
  }, [entry.name, entry.kind]);

  return (
    <input
      ref={ref}
      type="text"
      aria-label="Rename item"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          void commitRename(entry.path, value);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          cancelRename();
        }
      }}
      onBlur={() => void commitRename(entry.path, value)}
      className={className ?? 'px-1 py-0 text-xs outline-none w-full'}
      style={{
        background: 'var(--wf-bg-content)',
        color: 'var(--wf-text-primary)',
        border: '1px solid var(--wf-focus-ring)',
        borderRadius: '4px',
      }}
    />
  );
};
