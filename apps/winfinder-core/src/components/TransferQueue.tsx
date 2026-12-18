import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { formatBytes } from '../utils/format';

export const TransferQueue: React.FC = () => {
  const transfers = useAppStore((s) => s.transfers);
  const cancelTransfer = useAppStore((s) => s.cancelTransfer);

  return (
    <div
      data-testid="transfer-queue"
      className="fixed bottom-10 right-4 z-40 w-80 flex flex-col gap-2 pointer-events-none"
    >
      <AnimatePresence initial={false}>
        {transfers.map((tr) => {
          const pct =
            tr.totalBytes > 0 ? Math.min(100, Math.round((tr.transferredBytes / tr.totalBytes) * 100)) : 0;
          const r = 13;
          const c = 2 * Math.PI * r;
          const dashOffset = c - (pct / 100) * c;

          return (
            <motion.div
              key={tr.id}
              layout
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 460, damping: 34 }}
              className="wf-glass-panel p-3 flex items-center gap-3 text-xs pointer-events-auto"
            >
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
                  style={{ transition: 'stroke-dashoffset 180ms ease' }}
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
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
