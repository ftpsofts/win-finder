import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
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
      className="wf-tabbar flex items-center gap-1 px-2 py-1 overflow-x-auto"
      style={{
        background: 'var(--wf-bg-toolbar)',
        borderBottom: '1px solid var(--wf-border-subtle)',
        minHeight: '32px',
      }}
    >
      <AnimatePresence initial={false}>
        {tabs.map((tab) => {
          const active = tab.id === activeTabId;
          return (
            <motion.div
              key={tab.id}
              layout
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={{ type: 'spring', stiffness: 520, damping: 38 }}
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
              className={`group wf-hover-tab flex items-center gap-2 px-3 py-1.5 text-[13px] cursor-pointer flex-1 min-w-[120px] max-w-[260px] justify-center relative z-10 ${active ? 'font-semibold' : 'font-medium'}`}
              style={{
                color: active ? 'var(--wf-text-primary)' : 'var(--wf-text-secondary)',
                borderRadius: 'var(--wf-radius-pill)',
              }}
            >
              {active && (
                <motion.span
                  layoutId="wf-active-tab-pill"
                  transition={{ type: 'spring', stiffness: 520, damping: 36 }}
                  className="wf-tab-pill-active absolute inset-0 -z-10"
                  style={{
                    background: 'var(--wf-bg-tab-active)',
                    borderRadius: 'var(--wf-radius-pill)',
                    border: '1px solid var(--wf-border-subtle)',
                  }}
                />
              )}
              <span className="truncate">{tab.title}</span>
              {tabs.length > 1 && (
                <button
                  type="button"
                  aria-label={`Close tab ${tab.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.id);
                  }}
                  className="opacity-60 hover:opacity-100 rounded p-0.5 transition-opacity absolute right-1.5 border-none bg-transparent cursor-pointer"
                  style={{ color: 'var(--wf-icon-secondary)' }}
                >
                  <X size={11} />
                </button>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
      <motion.button
        type="button"
        whileTap={{ scale: 0.9 }}
        aria-label="New tab"
        data-testid="new-tab-btn"
        onClick={() => createTab()}
        className="wf-focusable wf-hover-btn shrink-0 p-1 rounded border-none bg-transparent cursor-pointer"
        style={{
          color: 'var(--wf-icon-primary)',
          borderRadius: 'var(--wf-radius-control)',
        }}
      >
        <Plus size={14} />
      </motion.button>
    </div>
  );
};
