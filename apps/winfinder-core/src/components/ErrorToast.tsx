import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Info, ShieldAlert, X } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';

export const ErrorToastStack: React.FC = () => {
  const toasts = useAppStore((s) => s.toasts);
  const dismiss = useAppStore((s) => s.dismissToast);

  return (
    <div className="fixed top-14 right-4 z-50 flex flex-col gap-2 w-80 pointer-events-none">
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const icon =
            t.level === 'error' ? (
              t.uacRecommended ? (
                <ShieldAlert size={16} style={{ color: 'var(--wf-danger)' }} />
              ) : (
                <AlertTriangle size={16} style={{ color: 'var(--wf-danger)' }} />
              )
            ) : (
              <Info size={16} style={{ color: 'var(--wf-accent)' }} />
            );
          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, x: 24, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 460, damping: 34 }}
              role="status"
              data-testid={`toast-${t.level}`}
              className="wf-glass-panel p-3 flex items-start gap-2.5 text-xs pointer-events-auto"
            >
              <div className="shrink-0 mt-0.5">{icon}</div>
              <div className="flex-1 min-w-0">
                <div className="font-semibold">{t.title}</div>
                <div className="mt-0.5 break-words" style={{ color: 'var(--wf-text-secondary)' }}>
                  {t.body}
                </div>
                {t.uacRecommended && (
                  <div className="mt-1 text-[10px]" style={{ color: 'var(--wf-warning)' }}>
                    Try relaunching WinFinder as Administrator for protected NTFS locations.
                  </div>
                )}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(t.id)}
                className="border-none bg-transparent cursor-pointer p-0"
                style={{ color: 'var(--wf-icon-secondary)' }}
              >
                <X size={13} />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
