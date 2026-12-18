import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { splitBreadcrumbs } from '../utils/format';

export const PathBar: React.FC = () => {
  const visible = useAppStore((s) => s.settings.pathBarVisible);
  const tab = useAppStore((s) => s.tabs.find((t) => t.id === s.activeTabId) ?? s.tabs[0]!);
  const navigate = useAppStore((s) => s.navigate);
  const editing = useAppStore((s) => s.pathBarEditing);
  const setEditing = useAppStore((s) => s.setPathBarEditing);

  const [draft, setDraft] = useState(tab.path);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(tab.path);
  }, [tab.path, editing]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  if (!visible) return null;

  const crumbs = splitBreadcrumbs(tab.path);

  return (
    <div
      data-testid="path-bar"
      className="wf-pathbar flex items-center gap-1 px-3 text-[13px] font-medium shrink-0 overflow-x-auto"
      onDoubleClick={() => setEditing(true)}
    >
      {editing ? (
        <form
          className="w-full"
          onSubmit={(e) => {
            e.preventDefault();
            setEditing(false);
            if (draft.trim()) void navigate(draft.trim());
          }}
        >
          <input
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => setEditing(false)}
            aria-label="Edit folder path"
            className="w-full px-2 py-0.5 text-xs outline-none"
            style={{
              background: 'var(--wf-bg-content)',
              color: 'var(--wf-text-primary)',
              border: '1px solid var(--wf-focus-ring)',
              borderRadius: 'var(--wf-radius-control)',
              fontFamily: 'var(--wf-font-mono)',
            }}
          />
        </form>
      ) : (
        crumbs.map((c, idx) => (
          <React.Fragment key={c.path}>
            {idx > 0 && <ChevronRight size={11} style={{ color: 'var(--wf-text-muted)' }} />}
            <button
              type="button"
              onClick={() => void navigate(c.path)}
              className="wf-hover-btn px-2 py-0.5 border-none bg-transparent cursor-pointer truncate"
              style={{
                borderRadius: 'var(--wf-radius-item)',
                color: idx === crumbs.length - 1 ? 'var(--wf-text-primary)' : 'var(--wf-text-secondary)',
                fontWeight: idx === crumbs.length - 1 ? 600 : 400,
              }}
            >
              {c.label}
            </button>
          </React.Fragment>
        ))
      )}
    </div>
  );
};
