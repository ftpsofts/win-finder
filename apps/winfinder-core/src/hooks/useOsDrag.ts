import type React from 'react';
import { isTauriRuntime, wfClient } from '../ipc/client';

const DRAG_THRESHOLD_PX = 6;
let lastOsDragTimestamp = 0;

/**
 * Returns true immediately after a native OS drag gesture so the trailing click
 * event does not accidentally trigger 1-click Quick Look or rename.
 */
export function wasRecentOsDrag(): boolean {
  return Date.now() - lastOsDragTimestamp < 350;
}

/**
 * Initiates a genuine native OS file drag-and-drop (Windows OLE DoDragDrop CF_HDROP)
 * once the pointer moves past a 6px threshold while holding the primary mouse button.
 * Allows dragging files directly into Chrome, Edge, Discord, Explorer, Desktop, etc.
 */
export function startPointerOsDrag(
  e: React.PointerEvent,
  paths: string[],
): void {
  if (!isTauriRuntime() || e.button !== 0 || paths.length === 0) return;
  const target = e.target as HTMLElement | null;
  if (target?.closest('button, input, textarea, select')) return;

  const startX = e.clientX;
  const startY = e.clientY;
  let started = false;

  const cleanup = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', cleanup);
    window.removeEventListener('pointercancel', cleanup);
  };

  const onMove = (moveEvent: PointerEvent) => {
    if (started) return;
    if ((moveEvent.buttons & 1) === 0) {
      cleanup();
      return;
    }
    const dx = moveEvent.clientX - startX;
    const dy = moveEvent.clientY - startY;
    if (dx * dx + dy * dy >= DRAG_THRESHOLD_PX * DRAG_THRESHOLD_PX) {
      started = true;
      lastOsDragTimestamp = Date.now();
      cleanup();
      void wfClient.startOsDrag(paths).catch(() => {});
    }
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', cleanup);
  window.addEventListener('pointercancel', cleanup);
}
