import React from 'react';
import { AlertTriangle, Info, ShieldAlert, X } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';

export const ErrorToastStack: React.FC = () => {
  const toasts = useAppStore((s) => s.toasts);
  const dismiss = useAppStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-14 right-4 z-50 flex flex-col gap-2 w-80">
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
          <div
            key={t.id}
            role="status"
            data-testid={`toast-${t.level}`}
            className="wf-glass-panel p-3 flex items-start gap-2.5 text-xs"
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
          </div>
        );
      })}
    </div>
  );
};
