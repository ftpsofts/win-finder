import type { KeymapPreset } from '@winfinder/shared-types';

export type KeyAction =
  | 'open'
  | 'rename'
  | 'parent'
  | 'back'
  | 'forward'
  | 'newTab'
  | 'closeTab'
  | 'nextTab'
  | 'prevTab'
  | 'newFolder'
  | 'quickLook'
  | 'getInfo'
  | 'toggleHidden'
  | 'viewIcon'
  | 'viewList'
  | 'viewColumn'
  | 'viewGallery'
  | 'focusPathBar'
  | 'focusSearch'
  | 'selectAll'
  | 'copy'
  | 'cut'
  | 'paste'
  | 'trash'
  | 'deletePermanent'
  | 'undo'
  | 'redo'
  | 'refresh'
  | 'escape';

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

export function matchKeyAction(
  e: KeyboardEvent,
  preset: KeymapPreset,
): KeyAction | null {
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();

  if (key === 'escape') return 'escape';
  // Intercept F5 before input checks so WebView never reloads the whole app back to Home.
  if (e.key === 'F5' && !e.altKey) return 'refresh';

  // Global modifier shortcuts (allowed even when navigating lists)
  if (mod && !e.altKey) {
    if (key === 'r' && !e.shiftKey) return 'refresh';
    if (key === 't' && !e.shiftKey) return 'newTab';
    if (key === 'w' && !e.shiftKey) return 'closeTab';
    if (key === 'tab') return e.shiftKey ? 'prevTab' : 'nextTab';
    if (key === 'n' && e.shiftKey) return 'newFolder';
    if (key === 'i' && !e.shiftKey) return 'getInfo';
    if (key === 'f' && !e.shiftKey) return 'focusSearch';
    if (key === 'l' && !e.shiftKey) return 'focusPathBar';
    if (key === 'h' && !e.shiftKey) return 'toggleHidden';
    if (key === '.' && e.shiftKey) return 'toggleHidden';
    if (key === '1') return 'viewIcon';
    if (key === '2') return 'viewList';
    if (key === '3') return 'viewColumn';
    if (key === '4') return 'viewGallery';
    if (key === 'a' && !e.shiftKey) return 'selectAll';
    if (key === 'c' && !e.shiftKey) return 'copy';
    if (key === 'x' && !e.shiftKey) return 'cut';
    if (key === 'v' && !e.shiftKey) return 'paste';
    if (key === 'z' && !e.shiftKey) return 'undo';
    if (key === 'y' && !e.shiftKey) return 'redo';
    if (preset === 'macos') {
      if (key === 'z' && e.shiftKey) return 'redo';
      if (key === 'o' && !e.shiftKey) return 'open';
      if (key === 'arrowdown') return 'open';
      if (key === 'arrowup') return 'parent';
      if (key === '[') return 'back';
      if (key === ']') return 'forward';
      if (key === 'g' && e.shiftKey) return 'focusPathBar';
      if (key === 'backspace') return 'trash';
    }
  }

  // Alt navigation shortcuts
  if (e.altKey && !mod) {
    if (key === 'arrowleft') return 'back';
    if (key === 'arrowright') return 'forward';
    if (key === 'arrowup') return 'parent';
    if (key === 'd') return 'focusPathBar';
    if (key === 'enter') return 'getInfo';
  }

  // Non-modifier shortcuts yield to editable text controls
  if (isEditableTarget(e.target)) return null;

  if (e.key === ' ') return 'quickLook';
  if (e.key === 'Delete') return e.shiftKey ? 'deletePermanent' : 'trash';

  if (preset === 'windows') {
    if (e.key === 'Enter' && !mod && !e.altKey) return 'open';
    if (e.key === 'F2' && !mod && !e.altKey) return 'rename';
    if (e.key === 'Backspace' && !mod && !e.altKey) return 'parent';
  } else {
    if (e.key === 'Enter' && !mod && !e.altKey) return 'rename';
    if (e.key === 'F2' && !mod && !e.altKey) return 'rename';
  }

  return null;
}

export function getKeymapSummary(preset: KeymapPreset): { open: string; rename: string; parent: string; redo: string } {
  return preset === 'windows'
    ? { open: 'Enter', rename: 'F2', parent: 'Alt+↑ / Backspace', redo: 'Ctrl+Y' }
    : { open: 'Ctrl/⌘+O', rename: 'Enter', parent: 'Ctrl/⌘+↑', redo: 'Ctrl/⌘+Shift+Z' };
}
