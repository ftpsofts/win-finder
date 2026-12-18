import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';

export const TabBar: React.FC = () => {
  const tabs = useAppStore((s) => s.tabs);
  const activeTabId = useAppStore((s) => s.activeTabId);
  const selectTab = useAppStore((s) => s.selectTab);
  const closeTab = useAppStore((s) => s.closeTab);
  const createTab = useAppStore((s) => s.createTab);
  const reorderTabs = useAppStore((s) => s.reorderTabs);

  const [dragTabId, setDragTabId] = useState<string | null>(null);

  if (tabs.length === 0) return null;

  return (
    <div
      data-testid="tab-bar"
      className="flex items-center gap-1 px-2 py-1 overflow-x-auto"
      style={{
        background: 'var(--wf-bg-toolbar)',
        borderBottom: '1px solid var(--wf-border-subtle)',
        minHeight: '30px',
      }}
    >
      {tabs.map((tab) => {
        const active = tab.id === activeTabId;
        return (
          <div
            key={tab.id}
            role="tab"
            aria-selected={active}
            draggable
            data-testid={`tab-${tab.title}`}
            onDragStart={() => setDragTabId(tab.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragTabId && dragTabId !== tab.id) {
                reorderTabs(dragTabId, tab.id);
              }
              setDragTabId(null);
            }}
            onClick={() => selectTab(tab.id)}
            className={`group flex items-center gap-2 px-3 py-1 text-xs cursor-pointer flex-1 min-w-[110px] max-w-[260px] justify-center relative transition-colors ${active ? 'wf-tab-pill-active font-medium' : ''}`}
            style={{
              background: active ? 'var(--wf-bg-tab-active)' : 'transparent',
              color: active ? 'var(--wf-text-primary)' : 'var(--wf-text-secondary)',
              borderRadius: 'var(--wf-radius-pill)',
              border: active ? '1px solid var(--wf-border-subtle)' : '1px solid transparent',
            }}
          >
            <span className="truncate">{tab.title}</span>
            {tabs.length > 1 && (
              <button
                type="button"
                aria-label={`Close tab ${tab.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tab.id);
                }}
                className="opacity-60 hover:opacity-100 rounded p-0.5 transition-opacity absolute right-1.5"
                style={{ color: 'var(--wf-icon-secondary)' }}
              >
                <X size={11} />
              </button>
            )}
          </div>
        );
      })}
      <button
        type="button"
        aria-label="New tab"
        data-testid="new-tab-btn"
        onClick={() => createTab()}
        className="wf-focusable shrink-0 p-1 rounded hover:opacity-100 opacity-75 transition-opacity"
        style={{
          color: 'var(--wf-icon-primary)',
          borderRadius: 'var(--wf-radius-control)',
        }}
      >
        <Plus size={14} />
      </button>
    </div>
  );
};
