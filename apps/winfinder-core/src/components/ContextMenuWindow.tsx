import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { COLOR_TAGS } from '@winfinder/shared-types';
import { wfClient, type CtxMenuPayload } from '../ipc/client';
import { applyActiveTheme, loadRegisteredThemes } from '../themes/registry';

const THEMES = loadRegisteredThemes();

/**
 * Standalone transparent popup view rendered inside the `wf-ctx-menu` OS window.
 * Gives the exact macOS Liquid Glass context menu UI while physically extending
 * outside the WinFinder main window bounds without clipping.
 */
export const ContextMenuWindow: React.FC = () => {
  const [payload, setPayload] = useState<CtxMenuPayload | null>(null);
  const [nonce, setNonce] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const applyPayload = (next: CtxMenuPayload) => {
      const theme = THEMES.find((t) => t.id === next.themeId) ?? THEMES[0];
      if (theme) {
        applyActiveTheme(theme, next.mode, 'win11', true, false);
      }
      setPayload(next);
      setNonce((n) => n + 1);
    };

    void wfClient.getCtxMenuPayload().then((initial) => {
      if (initial) applyPayload(initial);
    });

    let unlisten: (() => void) | null = null;
    void wfClient.onCtxMenuOpen(applyPayload).then((fn) => {
      unlisten = fn;
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void wfClient.selectCtxMenu(null);
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      unlisten?.();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el || !payload) return;
    const syncSize = () => {
      const rect = el.getBoundingClientRect();
      // +12px padding accommodates drop shadow inside the frameless popup window.
      void wfClient.resizeCtxMenu(Math.ceil(rect.width) + 12, Math.ceil(rect.height) + 12);
    };
    syncSize();
    const obs = new ResizeObserver(syncSize);
    obs.observe(el);
    return () => obs.disconnect();
  }, [payload]);

  if (!payload) return null;

  return (
    <div
      className="w-full h-full flex items-start justify-start p-1.5"
      style={{ background: 'transparent' }}
      onContextMenu={(e) => {
        e.preventDefault();
        void wfClient.selectCtxMenu(null);
      }}
    >
      <motion.div
        key={nonce}
        ref={menuRef}
        role="menu"
        data-testid="floating-context-menu"
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.09, ease: [0.22, 1, 0.36, 1] }}
        className="wf-mac-menu w-[240px] max-h-[calc(100vh-12px)] overflow-y-auto"
      >
        {payload.items.map((item) => {
          if (item.kind === 'sep') {
            return <div key={item.id} className="wf-mac-menu-sep" />;
          }
          if (item.kind === 'tags') {
            return (
              <div key={item.idPrefix} className="px-2.5 py-1.5 flex items-center gap-1.5">
                <span className="text-[11px] mr-1" style={{ color: 'var(--wf-text-muted)' }}>
                  Tags
                </span>
                {COLOR_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    title={`Tag: ${tag}`}
                    aria-label={`Tag ${tag}`}
                    onClick={() => void wfClient.selectCtxMenu(`${item.idPrefix}${tag}`)}
                    className="w-3.5 h-3.5 rounded-full border-none cursor-pointer transition-transform hover:scale-125"
                    style={{ background: `var(--wf-tag-${tag})` }}
                  />
                ))}
                <button
                  type="button"
                  title="Clear tags"
                  onClick={() => void wfClient.selectCtxMenu(item.clearId)}
                  className="text-[10.5px] border-none bg-transparent cursor-pointer ml-auto"
                  style={{ color: 'var(--wf-text-muted)' }}
                >
                  Clear
                </button>
              </div>
            );
          }
          return (
            <button
              key={item.id}
              type="button"
              disabled={item.disabled}
              onClick={() => void wfClient.selectCtxMenu(item.id)}
              className="wf-mac-menu-item w-full text-left border-none bg-transparent cursor-pointer disabled:opacity-40"
              style={{
                color: item.danger ? 'var(--wf-danger)' : 'var(--wf-text-primary)',
              }}
            >
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </motion.div>
    </div>
  );
};
