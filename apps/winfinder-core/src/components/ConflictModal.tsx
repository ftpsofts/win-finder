import React, { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { formatBytes, formatDate } from '../utils/format';

export const ConflictModal: React.FC = () => {
  const conflict = useAppStore((s) => s.conflicts[0] ?? null);
  const resolveConflict = useAppStore((s) => s.resolveConflict);
  const [applyToAll, setApplyToAll] = useState(false);

  if (!conflict) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.34)' }}>
      <div
        role="dialog"
        aria-label="File conflict"
        data-testid="conflict-modal"
        className="wf-glass-panel w-full max-w-md p-5 flex flex-col gap-4"
        style={{ boxShadow: 'var(--wf-shadow-modal)' }}
      >
        <div className="flex items-start gap-3">
          <AlertCircle size={22} style={{ color: 'var(--wf-warning)' }} className="shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-semibold">
              &ldquo;{conflict.sourceName}&rdquo; already exists in this location
            </div>
            <div className="text-xs mt-1" style={{ color: 'var(--wf-text-secondary)' }}>
              Source: {formatBytes(conflict.sourceSizeBytes)} · {formatDate(conflict.sourceModifiedUnixMs)}
              <br />
              Existing: {formatBytes(conflict.destinationSizeBytes)} · {formatDate(conflict.destinationModifiedUnixMs)}
            </div>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--wf-text-secondary)' }}>
          <input
            type="checkbox"
            checked={applyToAll}
            onChange={(e) => setApplyToAll(e.target.checked)}
          />
          Apply to all remaining conflicts ({conflict.remainingCount})
        </label>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => resolveConflict('skip', applyToAll)}
            className="px-3 py-1.5 text-xs border-none cursor-pointer"
            style={{
              background: 'var(--wf-bg-hover)',
              color: 'var(--wf-text-primary)',
              borderRadius: 'var(--wf-radius-control)',
            }}
          >
            Skip
          </button>
          <button
            type="button"
            onClick={() => resolveConflict('keepBoth', applyToAll)}
            className="px-3 py-1.5 text-xs border-none cursor-pointer"
            style={{
              background: 'var(--wf-bg-hover)',
              color: 'var(--wf-text-primary)',
              borderRadius: 'var(--wf-radius-control)',
            }}
          >
            Keep Both
          </button>
          <button
            type="button"
            onClick={() => resolveConflict('replace', applyToAll)}
            className="px-3 py-1.5 text-xs font-medium border-none cursor-pointer"
            style={{
              background: 'var(--wf-accent)',
              color: 'var(--wf-text-on-accent)',
              borderRadius: 'var(--wf-radius-control)',
            }}
          >
            Replace
          </button>
        </div>
      </div>
    </div>
  );
};
