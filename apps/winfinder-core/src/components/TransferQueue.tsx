import React from 'react';
import { X } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { formatBytes } from '../utils/format';

export const TransferQueue: React.FC = () => {
  const transfers = useAppStore((s) => s.transfers);
  const cancelTransfer = useAppStore((s) => s.cancelTransfer);

  if (transfers.length === 0) return null;

  return (
    <div
      data-testid="transfer-queue"
      className="fixed bottom-10 right-4 z-40 w-80 flex flex-col gap-2"
    >
      {transfers.map((tr) => {
        const pct =
          tr.totalBytes > 0 ? Math.min(100, Math.round((tr.transferredBytes / tr.totalBytes) * 100)) : 0;
        const r = 13;
        const c = 2 * Math.PI * r;
        const dashOffset = c - (pct / 100) * c;

        return (
          <div key={tr.id} className="wf-glass-panel p-3 flex items-center gap-3 text-xs">
            <svg width="34" height="34" className="shrink-0 -rotate-90">
              <circle
                cx="17"
                cy="17"
                r={r}
                stroke="var(--wf-border-subtle)"
                strokeWidth="3"
                fill="none"
              />
              <circle
                cx="17"
                cy="17"
                r={r}
                stroke={tr.status === 'failed' ? 'var(--wf-danger)' : 'var(--wf-accent)'}
                strokeWidth="3"
                strokeDasharray={c}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
                fill="none"
              />
            </svg>
            <div className="flex-1 min-w-0">
              <div className="font-semibold capitalize truncate">
                {tr.kind}: {tr.currentFile}
              </div>
              <div className="text-[10px]" style={{ color: 'var(--wf-text-secondary)' }}>
                {tr.status === 'completed'
                  ? 'Completed'
                  : tr.status === 'failed'
                    ? tr.error ?? 'Failed'
                    : `${pct}% · ${formatBytes(tr.bytesPerSecond)}/s`}
              </div>
            </div>
            {tr.status === 'running' && (
              <button
                type="button"
                aria-label="Cancel transfer"
                onClick={() => cancelTransfer(tr.id)}
                className="p-1 border-none bg-transparent cursor-pointer"
                style={{ color: 'var(--wf-icon-secondary)' }}
              >
                <X size={14} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};
