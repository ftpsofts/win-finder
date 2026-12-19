import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { COLOR_TAGS } from '@winfinder/shared-types';
import { wfClient, type CtxMenuPayload } from '../ipc/client';
import { applyActiveTheme, loadRegisteredThemes } from '../themes/registry';

const THEMES = loadRegisteredThemes();

// Invisible transparent padding so the soft drop shadow fades cleanly to 0 before the HWND edge.
const PAD_X = 24; // px-3 (12 left + 12 right)
const PAD_TOP = 8; // pt-2
const PAD_BOTTOM = 14; // pb-3.5
const PAD_Y = PAD_TOP + PAD_BOTTOM;

/**
 * Standalone transparent popup view rendered inside the `wf-ctx-menu` OS window.
 * Gives the exact macOS Liquid Glass context menu UI while physically extending
 * outside the WinFinder main window bounds without clipping.
 */
export const ContextMenuWindow: React.FC = () => {
  const [payload, setPayload] = useState<CtxMenuPayload | null>(null);
  const [nonce, setNonce] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const lastSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });

  useEffect(() => {
    const applyPayload = (next: CtxMenuPayload) => {
      const theme = THEMES.find((t) => t.id === next.themeId) ?? THEMES[0];
      if (theme) {
        applyActiveTheme(theme, next.mode, 'win11', true, false);
      }
      lastSizeRef.current = { w: 0, h: 0 };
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
    const onBlur = () => {
      void wfClient.hideCtxMenu();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);

    return () => {
      unlisten?.();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el || !payload) return;
    // Measure scrollHeight + borders (never getBoundingClientRect) so Framer Motion's
    // initial scale(0.96) and CSS max-height clamping never cause a shrinking feedback loop.
    const syncSize = () => {
      const style = getComputedStyle(el);
      const borderY =
        (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0);
      const fullW = Math.ceil(el.offsetWidth) + PAD_X;
      const fullH = Math.ceil(el.scrollHeight + borderY) + PAD_Y;
      if (fullW === lastSizeRef.current.w && fullH === lastSizeRef.current.h) return;
      lastSizeRef.current = { w: fullW, h: fullH };
      void wfClient.resizeCtxMenu(fullW, fullH);
    };
    syncSize();
    const raf = requestAnimationFrame(syncSize);
    return () => cancelAnimationFrame(raf);
  }, [payload, nonce]);

  if (!payload) return null;

  return (
    <div
      className="w-full h-full flex items-start justify-start px-3 pt-2 pb-3.5"
      style={{ background: 'transparent' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          void wfClient.selectCtxMenu(null);
        }
      }}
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
        className="wf-mac-menu wf-mac-menu-floating w-[240px] max-h-[calc(100vh-22px)] overflow-y-auto"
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
